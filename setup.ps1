# Savepoint one-time deployment. Run from this folder in PowerShell:  .\setup.ps1
# It opens your browser to sign in to Supabase and GitHub. Secrets are never written into the repo.
$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot

Write-Host "`n== Savepoint setup ==" -ForegroundColor Cyan
$ref     = Read-Host 'Supabase project ref (the xxxx in https://xxxx.supabase.co)'
$anon    = Read-Host 'Supabase anon / publishable key (Project Settings > API)'
$twId    = Read-Host 'Twitch Client ID'
$twSec   = Read-Host 'Twitch Client Secret' -AsSecureString
$repo    = Read-Host 'GitHub repo name [savepoint]'
if (-not $repo) { $repo = 'savepoint' }

Write-Host "`n-- GitHub sign-in" -ForegroundColor Cyan
gh auth status 2>$null; if ($LASTEXITCODE -ne 0) { gh auth login --web --git-protocol https }
$owner = gh api user --jq .login
$origin = "https://$($owner.ToLower()).github.io"

Write-Host "`n-- Supabase: database, secrets and game-data function" -ForegroundColor Cyan
npx -y supabase login
npx -y supabase link --project-ref $ref
npx -y supabase db push
$tmp = New-TemporaryFile
$plain = [Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR($twSec))
"TWITCH_CLIENT_ID=$twId`nTWITCH_CLIENT_SECRET=$plain`nALLOWED_ORIGINS=$origin,http://localhost:5173" | Set-Content -Encoding ascii $tmp
try { npx -y supabase secrets set --env-file $tmp } finally { Remove-Item $tmp -Force; $plain = $null }
npx -y supabase functions deploy igdb --no-verify-jwt

Write-Host "`n-- GitHub: repository, settings and Pages" -ForegroundColor Cyan
if (-not (git rev-parse --verify HEAD 2>$null)) { git add -A; git commit -m 'Initial commit' }
gh repo view "$owner/$repo" 2>$null
if ($LASTEXITCODE -ne 0) { gh repo create $repo --public --source . --remote origin --push } else { git push -u origin HEAD:main }
gh variable set VITE_SUPABASE_URL --body "https://$ref.supabase.co" --repo "$owner/$repo"
gh variable set VITE_SUPABASE_ANON_KEY --body $anon --repo "$owner/$repo"
gh api -X POST "repos/$owner/$repo/pages" -f build_type=workflow 2>$null
gh api -X PUT "repos/$owner/$repo/pages" -f build_type=workflow 2>$null
gh workflow run deploy.yml --repo "$owner/$repo"

$site = "$origin/$repo/"
Write-Host "`nDone. Your site will be live in about two minutes at:" -ForegroundColor Green
Write-Host "  $site" -ForegroundColor Green
Write-Host "`nFinish in the Supabase dashboard (Authentication > URL Configuration):"
Write-Host "  Site URL:       $site"
Write-Host "  Redirect URLs:  $site**   and   http://localhost:5173/**"
Write-Host "Then follow the Google sign-in steps in SETUP.md."
