# The key is used only in the child process and is never stored on disk.
Set-Location -LiteralPath $PSScriptRoot
$secret = Read-Host "Pricemend API key" -AsSecureString
$previous = $env:PRICEMEND_API_KEY
try {
    $env:PRICEMEND_API_KEY = [System.Net.NetworkCredential]::new("", $secret).Password
    node dist/server.mjs
} finally {
    $env:PRICEMEND_API_KEY = $previous
    $secret.Dispose()
}
