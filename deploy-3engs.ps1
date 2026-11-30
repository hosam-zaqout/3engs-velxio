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
Write-Host "== build cache bucket (compiled firmware, survives restarts) =="
$B = "engs-website-sim-cache"
& $g storage buckets describe "gs://$B" --project $P 2>$null | Out-Null
if ($LASTEXITCODE -ne 0) { & $g storage buckets create "gs://$B" --location $R --project $P --uniform-bucket-level-access }
$SA = & $g run services describe velxio --region $R --project $P --format "value(spec.template.spec.serviceAccountName)" 2>$null
if (-not $SA) { $num = & $g projects describe $P --format "value(projectNumber)"; $SA = "$num-compute@developer.gserviceaccount.com" }
& $g storage buckets add-iam-policy-binding "gs://$B" --member "serviceAccount:$SA" --role roles/storage.objectAdmin --project $P | Out-Null
Write-Host "== cloud build (20-40 min) =="
& $g builds submit --config cloudbuild.3engs.yaml --project $P --region $R .
Write-Host "== deploy =="
& $g run deploy velxio --image "$R-docker.pkg.dev/$P/sim/velxio:latest" --region $R --project $P --port 80 --cpu 4 --memory 8Gi --no-cpu-throttling --min-instances 0 --max-instances 1 --concurrency 20 --timeout 3600 --session-affinity --cpu-boost --allow-unauthenticated --execution-environment gen2 --add-volume "name=cache,type=cloud-storage,bucket=$B" --add-volume-mount "volume=cache,mount-path=/mnt/cache" --update-env-vars "VELXIO_ARTIFACT_CACHE=/mnt/cache/artifacts-3eng,VELXIO_ARTIFACT_CACHE_MAX_ENTRIES=5000,VELXIO_ARTIFACT_CACHE_MAX_AGE_S=31536000"
& $g run services describe velxio --region $R --project $P --format "value(status.url)"
Write-Host "== DONE =="
