# 3ENG.s — build the image and deploy it to the PRIVATE test service only (velxio-test).
#   powershell -ExecutionPolicy Bypass -File build-test-3engs.ps1          (full build)
#   powershell -ExecutionPolicy Bypass -File build-test-3engs.ps1 -Fast    (backend-only, minutes)
param([switch]$Fast)
$ErrorActionPreference = "Continue"
$g = "E:\3engs\gcsdk\bin\gcloud.cmd"
$P = "engs-website"; $R = "us-central1"
Set-Location "E:\3engs\velxio-src"
$t0 = Get-Date
if ($Fast) {
  & $g builds submit --config cloudbuild.3engs-fast.yaml --ignore-file .gcloudignore.fast --project $P --region $R .
} else {
  & $g builds submit --config cloudbuild.3engs.yaml --project $P --region $R .
}
& $g run deploy velxio-test --image "$R-docker.pkg.dev/$P/sim/velxio:latest" --region $R --project $P --port 80 --cpu 4 --memory 8Gi --no-cpu-throttling --min-instances 0 --max-instances 1 --timeout 3600 --no-allow-unauthenticated --execution-environment gen2 --add-volume "name=cache,type=cloud-storage,bucket=engs-website-sim-cache" --add-volume-mount "volume=cache,mount-path=/mnt/cache" --set-env-vars "THREEENGS_GATE=0,THREEENGS_NETLAB=1,THREEENGS_NET_SOCKET=127.0.0.1:9012,THREEENGS_WOKWIGW=/opt/wokwigw/wokwigw-linux,VELXIO_ARTIFACT_CACHE=/mnt/cache/artifacts-3eng,VELXIO_ARTIFACT_CACHE_MAX_ENTRIES=5000,VELXIO_ARTIFACT_CACHE_MAX_AGE_S=31536000"
Write-Host ("== TEST DONE in {0:N1} min ==" -f ((Get-Date) - $t0).TotalMinutes)
