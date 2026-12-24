# 3ENG.s - run the simulator on a VPS, step by step (from this PC).
#   .\vps.ps1 setup  -Ip 1.2.3.4      prepare the server (once)
#   .\vps.ps1 pull   -Ip 1.2.3.4      copy the simulator image to the server
#   .\vps.ps1 bench  -Ip 1.2.3.4      speed test (result: bench-hetzner.json)
#   .\vps.ps1 cache  -Ip 1.2.3.4      copy the ready compiled examples from Google
#   .\vps.ps1 live   -Ip 1.2.3.4      start it at https://sim.3engs.com (needs the DNS record)
#   .\vps.ps1 status -Ip 1.2.3.4
param(
  [Parameter(Mandatory = $true, Position = 0)][ValidateSet("setup", "pull", "bench", "cache", "live", "status")][string]$Step,
  [Parameter(Mandatory = $true)][ValidatePattern('^[0-9a-fA-F.:]+$')][string]$Ip,
  [string]$Name = "hetzner",
  [string]$SimHost = "sim.3engs.com"
)
$g = "E:\3engs\gcsdk\bin\gcloud.cmd"; $reg = "us-central1-docker.pkg.dev"; $img = "$reg/engs-website/sim/velxio:latest"
$dir = "/opt/3engs-sim"; $srv = "root@$Ip"
$opt = @("-o", "StrictHostKeyChecking=accept-new", "-o", "ServerAliveInterval=30")
function Invoke-Srv([string]$cmd) { & ssh @opt $srv $cmd; if ($LASTEXITCODE -ne 0) { throw "failed on the server: $cmd" } }
function Send-Files {
  Invoke-Srv "mkdir -p $dir/cache/artifacts-3eng"
  & scp @opt "$PSScriptRoot\docker-compose.yml" "$PSScriptRoot\docker-compose.bench.yml" "$PSScriptRoot\Caddyfile" "$PSScriptRoot\setup.sh" "${srv}:$dir/"
  if ($LASTEXITCODE -ne 0) { throw "copy failed" }
  Invoke-Srv "sed -i 's/\r`$//' $dir/setup.sh $dir/Caddyfile $dir/*.yml"
}
switch ($Step) {
  "setup" { Send-Files; Invoke-Srv "bash $dir/setup.sh" }
  "pull" {
    # Short-lived token (1 hour) through stdin: never on the command line, removed right after.
    $t = & $g auth print-access-token
    if (-not $t) { throw "gcloud is not signed in" }
    try {
      $t | & ssh @opt $srv "docker login -u oauth2accesstoken --password-stdin https://$reg"
      if ($LASTEXITCODE -ne 0) { throw "registry sign-in failed" }
      Invoke-Srv "docker pull $img"
    } finally { & ssh @opt $srv "docker logout $reg; rm -f /root/.docker/config.json"; $t = $null }
  }
  "bench" {
    Send-Files
    Invoke-Srv "cd $dir && docker compose -f docker-compose.bench.yml up -d"
    $tun = Start-Process ssh -ArgumentList ($opt + @("-o", "ExitOnForwardFailure=yes", "-N", "-L", "8088:127.0.0.1:8088", $srv)) -PassThru -WindowStyle Hidden
    try {
      $ok = $false
      foreach ($i in 1..60) { Start-Sleep 3; try { Invoke-RestMethod "http://127.0.0.1:8088/health" -TimeoutSec 5 | Out-Null; $ok = $true; break } catch {} }
      if (-not $ok) { throw "the simulator did not start: run  docker logs simbench-velxio-1  on the server" }
      & node "$PSScriptRoot\bench.mjs" "http://127.0.0.1:8088" $Name
      if (Test-Path "$PSScriptRoot\bench-google.json") { & node "$PSScriptRoot\bench.mjs" --compare google $Name }
    } finally {
      Stop-Process -Id $tun.Id -ErrorAction SilentlyContinue
      & ssh @opt $srv "cd $dir && docker compose -f docker-compose.bench.yml down -v"
    }
  }
  "cache" {
    $tmp = Join-Path $env:TEMP "3engs-artifacts"; New-Item -ItemType Directory -Force $tmp | Out-Null
    & $g storage rsync "gs://engs-website-sim-cache/artifacts-3eng" $tmp --recursive --project engs-website
    if ($LASTEXITCODE -ne 0) { throw "download failed" }
    & scp @opt -q -r "$tmp" "${srv}:$dir/cache/"
    if ($LASTEXITCODE -ne 0) { throw "upload failed" }
    Invoke-Srv "cp -rn $dir/cache/3engs-artifacts/. $dir/cache/artifacts-3eng/ && rm -r $dir/cache/3engs-artifacts && ls $dir/cache/artifacts-3eng | wc -l"
  }
  "live" {
    Send-Files
    # An old image has no keyless mode: it would refuse every student.
    Invoke-Srv "docker run --rm --entrypoint test $img -f /app/app/threeengs_remote.py || { echo 'old image: build a new one first (README step 6)'; exit 1; }"
    Invoke-Srv "cd $dir && SIM_HOST=$SimHost docker compose up -d"
    foreach ($i in 1..60) { Start-Sleep 3; try { Invoke-RestMethod "https://$SimHost/health" -TimeoutSec 5 | Out-Null; Write-Host "OK: https://$SimHost"; return } catch {} }
    throw "not answering yet: check the DNS record, then  .\vps.ps1 status -Ip $Ip"
  }
  "status" { Invoke-Srv "docker ps -a; free -h; df -h /; uptime; docker stats --no-stream" }
}
