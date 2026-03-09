$cacheRoot = Join-Path (Resolve-Path ".codex-tmp").Path "go-build"
New-Item -ItemType Directory -Force $cacheRoot | Out-Null
$env:GOCACHE = $cacheRoot
go test ./...
