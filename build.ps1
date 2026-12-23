# Test the rules and AI, then compile them to web/undershine.wasm.
#   .\build.ps1            tests + build
#   .\build.ps1 -Arena     also measure the skill ladder
param([switch]$Arena)
$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
cargo test --release --lib --quiet; if ($LASTEXITCODE) { throw 'tests failed' }
if ($Arena) { cargo run --release --quiet --bin arena -- 48 }
cargo build --release --lib --target wasm32-unknown-unknown --quiet; if ($LASTEXITCODE) { throw 'wasm build failed' }
Copy-Item target\wasm32-unknown-unknown\release\undershine.wasm web\undershine.wasm -Force
"web\undershine.wasm: $([math]::Round((Get-Item web\undershine.wasm).Length / 1KB)) KB"
