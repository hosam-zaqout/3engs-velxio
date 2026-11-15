# 3ENG.s — build + deploy the Velxio simulator to Cloud Run (project engs-website)
$ErrorActionPreference = "Continue"
$g = "E:\3engs\gcsdk\bin\gcloud.cmd"
$P = "engs-website"; $R = "us-central1"
Set-Location "E:\3engs\velxio-src"
& $g config set project $P
Write-Host "== enabling APIs =="
& $g services enable run.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com --project $P
Write-Host "== artifact registry =="
& $g artifacts repositories describe sim --location $R --project $P 2>$null
if ($LASTEXITCODE -ne 0) { & $g artifacts repositories create sim --repository-format docker --location $R --project $P --description "3ENG.s simulator" }
Write-Host "== cloud build (20-40 min) =="
& $g builds submit --config cloudbuild.3engs.yaml --project $P --region $R .
Write-Host "== deploy =="
& $g run deploy velxio --image "$R-docker.pkg.dev/$P/sim/velxio:latest" --region $R --project $P --port 80 --cpu 4 --memory 8Gi --no-cpu-throttling --min-instances 0 --max-instances 2 --concurrency 20 --timeout 3600 --session-affinity --cpu-boost --allow-unauthenticated --execution-environment gen2
& $g run services describe velxio --region $R --project $P --format "value(status.url)"
Write-Host "== DONE =="
