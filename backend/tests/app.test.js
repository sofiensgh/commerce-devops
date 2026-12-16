// Tests unitaires de l'API : la base de données est simulée (mock du module db)
// pour que la CI n'ait pas besoin d'un PostgreSQL. Les tests d'intégration
// réels se font avec docker-compose.
process.env.NODE_ENV = "test";

jest.mock("../src/db", () => ({
  query: jest.fn(),
  ping: jest.fn(),
  withTransaction: jest.fn(),
  close: jest.fn(),
  pool: {},
}));

const request = require("supertest");
const db = require("../src/db");
const { createApp } = require("../src/app");
const { validateOrderBody } = require("../src/routes/orders");

const app = createApp();

beforeEach(() => jest.resetAllMocks());

describe("Sondes de santé", () => {
  test("GET /health/live répond toujours 200", async () => {
    const res = await request(app).get("/health/live");
    expect(res.status).toBe(200);
    expect(res.body.status).toBe("ok");
  });

  test("GET /health = 200 quand la base répond", async () => {
    db.ping.mockResolvedValue();
    const res = await request(app).get("/health");
    expect(res.status).toBe(200);
    expect(res.body.database).toBe("up");
  });

  test("GET /health = 503 quand la base est indisponible", async () => {
    db.ping.mockRejectedValue(new Error("connection refused"));
    const res = await request(app).get("/health");
    expect(res.status).toBe(503);
    expect(res.body.database).toBe("down");
  });
});

describe("Métriques Prometheus", () => {
  test("GET /metrics expose les métriques HTTP et Node.js", async () => {
    await request(app).get("/health/live");
    const res = await request(app).get("/metrics");
    expect(res.status).toBe(200);
    expect(res.text).toContain("http_requests_total");
    expect(res.text).toContain("http_request_duration_seconds_bucket");
    expect(res.text).toContain("process_cpu_user_seconds_total");
    expect(res.text).toContain('app="commerce-backend"');
  });

  test("le label route utilise le pattern et non l'URL réelle", async () => {
    db.query.mockResolvedValue({ rows: [] });
    await request(app).get("/api/categories/12345");
    const res = await request(app).get("/metrics");
    expect(res.text).toContain('route="/api/categories/:id"');
    expect(res.text).not.toContain("12345");
  });
});

describe("CRUD catégories", () => {
  test("GET /api/categories renvoie la liste", async () => {
    db.query.mockResolvedValue({
      rows: [{ id: 1, name: "Livres", product_count: 2 }],
    });
    const res = await request(app).get("/api/categories");
    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(1);
  });

  test("POST /api/categories crée une catégorie", async () => {
    db.query.mockResolvedValue({ rows: [{ id: 1, name: "Livres" }] });
    const res = await request(app)
      .post("/api/categories")
      .send({ name: "  Livres " });
    expect(res.status).toBe(201);
    expect(db.query).toHaveBeenCalledWith(
      expect.stringContaining("INSERT INTO categories"),
      ["Livres", null],
    );
  });

  test("POST /api/categories refuse un nom manquant", async () => {
    const res = await request(app).post("/api/categories").send({});
    expect(res.status).toBe(400);
    expect(res.body.details).toContain("name est obligatoire");
    expect(db.query).not.toHaveBeenCalled();
  });

  test("un doublon (unique_violation) renvoie 409", async () => {
    db.query.mockRejectedValue(
      Object.assign(new Error("dup"), { code: "23505" }),
    );
    const res = await request(app)
      .post("/api/categories")
      .send({ name: "Livres" });
    expect(res.status).toBe(409);
  });

  test("GET /api/categories/:id inexistant renvoie 404", async () => {
    db.query.mockResolvedValue({ rows: [] });
    const res = await request(app).get("/api/categories/99");
    expect(res.status).toBe(404);
  });

  test("un identifiant non numérique renvoie 400", async () => {
    const res = await request(app).delete("/api/categories/abc");
    expect(res.status).toBe(400);
  });
});

describe("CRUD produits", () => {
  test("POST /api/products valide prix et stock", async () => {
    const res = await request(app)
      .post("/api/products")
      .send({ name: "Clavier", sku: "INF 001", price: -3, stock: 1.5 });
    expect(res.status).toBe(400);
    expect(res.body.details).toEqual(
      expect.arrayContaining([
        "sku a un format invalide",
        "price doit être >= 0",
        "stock doit être un entier",
      ]),
    );
  });

  test("PUT /api/products/:id sans champ renvoie 400", async () => {
    const res = await request(app).put("/api/products/1").send({});
    expect(res.status).toBe(400);
  });
});

describe("CRUD clients", () => {
  test("POST /api/customers refuse un email invalide", async () => {
    const res = await request(app)
      .post("/api/customers")
      .send({ first_name: "A", last_name: "B", email: "pas-un-email" });
    expect(res.status).toBe(400);
  });

  test("supprimer un client ayant des commandes renvoie 409", async () => {
    db.query.mockRejectedValue(
      Object.assign(new Error("fk"), { code: "23503" }),
    );
    const res = await request(app).delete("/api/customers/1");
    expect(res.status).toBe(409);
  });
});

describe("Commandes", () => {
  test("validateOrderBody fusionne les lignes d'un même produit", () => {
    const out = validateOrderBody({
      customer_id: 1,
      items: [
        { product_id: 2, quantity: 1 },
        { product_id: 2, quantity: 3 },
        { product_id: 5, quantity: 1 },
      ],
    });
    expect(out.items).toEqual([
      { product_id: 2, quantity: 4 },
      { product_id: 5, quantity: 1 },
    ]);
  });

  test("POST /api/orders sans ligne renvoie 400", async () => {
    const res = await request(app)
      .post("/api/orders")
      .send({ customer_id: 1, items: [] });
    expect(res.status).toBe(400);
  });

  test("PUT /api/orders/:id refuse un statut inconnu", async () => {
    const res = await request(app)
      .put("/api/orders/1")
      .send({ status: "LOST" });
    expect(res.status).toBe(400);
  });

  test("GET /api/orders?status=INVALID renvoie 400", async () => {
    const res = await request(app).get("/api/orders?status=INVALID");
    expect(res.status).toBe(400);
  });
});

test("route inconnue renvoie 404 JSON", async () => {
  const res = await request(app).get("/api/nope");
  expect(res.status).toBe(404);
  expect(res.body.error).toMatch(/introuvable/);
});

test("GET /api/products/:id inexistant renvoie 404", async () => {
  db.query.mockResolvedValue({ rows: [] });
  const res = await request(app).get("/api/products/99");
  expect(res.status).toBe(404);
});
