# 3ENG.s — build the image and deploy it to the PRIVATE test service only (velxio-test).
$ErrorActionPreference = "Continue"
$g = "E:\3engs\gcsdk\bin\gcloud.cmd"
$P = "engs-website"; $R = "us-central1"
Set-Location "E:\3engs\velxio-src"
& $g builds submit --config cloudbuild.3engs.yaml --project $P --region $R .
& $g run deploy velxio-test --image "$R-docker.pkg.dev/$P/sim/velxio:latest" --region $R --project $P --port 80 --cpu 4 --memory 8Gi --no-cpu-throttling --min-instances 0 --max-instances 1 --timeout 3600 --no-allow-unauthenticated --execution-environment gen2 --set-env-vars "THREEENGS_GATE=0,THREEENGS_NETLAB=1,THREEENGS_NET_SOCKET=127.0.0.1:9012,THREEENGS_WOKWIGW=/opt/wokwigw/wokwigw-linux"
Write-Host "== TEST DONE =="
