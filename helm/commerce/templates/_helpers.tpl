{{/* Nom complet de la release, tronqué à 63 caractères (limite DNS) */}}
{{- define "commerce.fullname" -}}
{{- if contains .Chart.Name .Release.Name -}}
{{- .Release.Name | trunc 63 | trimSuffix "-" -}}
{{- else -}}
{{- printf "%s-%s" .Release.Name .Chart.Name | trunc 63 | trimSuffix "-" -}}
{{- end -}}
{{- end -}}

{{/* Labels communs (recommandations Kubernetes) */}}
{{- define "commerce.labels" -}}
helm.sh/chart: {{ printf "%s-%s" .Chart.Name .Chart.Version | replace "+" "_" }}
app.kubernetes.io/part-of: {{ .Chart.Name }}
app.kubernetes.io/version: {{ .Values.global.imageTag | default .Chart.AppVersion | quote }}
app.kubernetes.io/managed-by: {{ .Release.Service }}
{{- end -}}

{{/* Sélecteur d'un composant : include "commerce.selectorLabels" (list . "backend") */}}
{{- define "commerce.selectorLabels" -}}
{{- $root := index . 0 -}}
app.kubernetes.io/name: {{ index . 1 }}
app.kubernetes.io/instance: {{ $root.Release.Name }}
{{- end -}}

{{/* Image complète : include "commerce.image" (list . .Values.backend.image) */}}
{{- define "commerce.image" -}}
{{- $root := index . 0 -}}
{{- $img := index . 1 -}}
{{- printf "%s/%s:%s" $root.Values.global.imageRegistry $img.repository ($img.tag | default $root.Values.global.imageTag) -}}
{{- end -}}

{{- define "commerce.backend.name" -}}{{ include "commerce.fullname" . }}-backend{{- end -}}
{{- define "commerce.frontend.name" -}}{{ include "commerce.fullname" . }}-frontend{{- end -}}
{{- define "commerce.postgresql.name" -}}{{ include "commerce.fullname" . }}-postgresql{{- end -}}

{{/* Secret contenant DB_USER / DB_PASSWORD */}}
{{- define "commerce.db.secretName" -}}
{{- .Values.postgresql.auth.existingSecret | default (printf "%s-db" (include "commerce.fullname" .)) -}}
{{- end -}}

{{- define "commerce.imagePullSecrets" -}}
{{- with .Values.global.imagePullSecrets }}
imagePullSecrets:
{{- toYaml . | nindent 2 }}
{{- end }}
{{- end -}}
