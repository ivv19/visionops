param(
    [Parameter(Mandatory)] [string]$OutputPath
)

$ErrorActionPreference = 'Stop'
$project = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '../..')).Path
$destination = [IO.Path]::GetFullPath($OutputPath)
if ([IO.Path]::GetExtension($destination) -ne '.zip') { throw 'OutputPath must end in .zip.' }
$runtimeVersion = 'v24.24.0'
$runtimeZip = "node-$runtimeVersion-win-x64.zip"
$downloadUrl = "https://nodejs.org/dist/$runtimeVersion/$runtimeZip"
$digest = '97CDE0E6F2BFC44422CDB37EA507CA06F257B8BD70852EE532D44684E46561FC'

Push-Location -LiteralPath $project
try {
    & npm.cmd run build
    if ($LASTEXITCODE -ne 0) { throw 'VisionOps build failed.' }
    & npm.cmd run build:recorder
    if ($LASTEXITCODE -ne 0) { throw 'Recorder build failed.' }
} finally {
    Pop-Location
}

$scratch = [IO.Directory]::CreateTempSubdirectory('visionops-pilot-').FullName
try {
    $runtimeArchive = Join-Path $scratch $runtimeZip
    & curl.exe --fail --silent --show-error --location --max-time 120 --output $runtimeArchive $downloadUrl
    if ($LASTEXITCODE -ne 0) { throw 'Node.js download failed.' }
    if ((Get-FileHash -LiteralPath $runtimeArchive -Algorithm SHA256).Hash -ne $digest) {
        throw 'Node.js archive does not match the pinned SHA-256.'
    }
    $runtimeSource = Join-Path $scratch 'vendor'
    New-Item -ItemType Directory -Path $runtimeSource | Out-Null
    $runtimeDir = "node-$runtimeVersion-win-x64"
    & tar.exe -xf $runtimeArchive -C $runtimeSource "$runtimeDir/node.exe" "$runtimeDir/LICENSE"
    if ($LASTEXITCODE -ne 0) { throw 'Could not extract Node.js or its license.' }

    $bundle = Join-Path $scratch 'VisionOps-Pilot'
    $bundleRuntime = Join-Path $bundle 'runtime'
    $docs = Join-Path $bundle 'docs'
    $licenses = Join-Path $bundle 'licenses'
    $bundleScripts = Join-Path $bundle 'scripts/pilot'
    $bundledCsvParser = Join-Path $bundleScripts 'node_modules/csv-parse'
    New-Item -ItemType Directory -Path $bundleRuntime, $docs, $licenses, $bundledCsvParser -Force | Out-Null
    Copy-Item -LiteralPath (Join-Path $project 'dist') -Destination (Join-Path $bundle 'app') -Recurse
    Copy-Item -LiteralPath (Join-Path $project 'dist-pilot/VisionOps-Recorder.html') -Destination $bundle
    foreach ($name in 'Start-VisionOps.cmd', 'local-server.mjs') {
        Copy-Item -LiteralPath (Join-Path $PSScriptRoot $name) -Destination $bundle
    }
    Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'summarize-results.mjs') -Destination $bundleScripts
    Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'summary-core.mjs') -Destination $bundleScripts
    $csvParser = Join-Path $project 'node_modules/csv-parse'
    Copy-Item -LiteralPath (Join-Path $csvParser 'package.json') -Destination $bundledCsvParser
    Copy-Item -LiteralPath (Join-Path $csvParser 'lib') -Destination $bundledCsvParser -Recurse
    Get-Content -LiteralPath (Join-Path $PSScriptRoot 'START-HERE.txt') -Encoding utf8 |
        Set-Content -LiteralPath (Join-Path $bundle 'START-HERE.txt') -Encoding utf8BOM
    foreach ($name in 'node.exe', 'LICENSE') {
        Copy-Item -LiteralPath (Join-Path $runtimeSource "$runtimeDir/$name") -Destination $bundleRuntime
    }
    @("Node.js $runtimeVersion Windows x64", $downloadUrl, "SHA-256 of original vendor ZIP: $digest") |
        Set-Content -LiteralPath (Join-Path $bundleRuntime 'SOURCE.txt') -Encoding utf8
    $dependencyLicenses = @{
        'react.txt' = 'react/LICENSE'
        'react-dom.txt' = 'react-dom/LICENSE'
        'scheduler.txt' = 'scheduler/LICENSE'
        'lucide-react.txt' = 'lucide-react/LICENSE'
        'tanstack-react-query.txt' = '@tanstack/react-query/LICENSE'
        'tanstack-query-core.txt' = '@tanstack/query-core/LICENSE'
        'vite.md' = 'vite/LICENSE.md'
        'csv-parse.txt' = 'csv-parse/LICENSE'
        'tesseract.js-core.txt' = 'tesseract.js-core/LICENSE'
    }
    foreach ($name in $dependencyLicenses.Keys) {
        $license = Join-Path $project ('node_modules/' + $dependencyLicenses[$name])
        Copy-Item -LiteralPath $license -Destination (Join-Path $licenses $name)
    }

    Copy-Item -LiteralPath (Join-Path $project 'scripts/ocr-NOTICE.txt') -Destination $licenses
    $pilot = Get-Content -LiteralPath (Join-Path $project 'docs/PILOT.md') -Encoding utf8 -Raw
    $pilot = $pilot -replace '项目简介、演示台词和技术证据见\s*\[黑客松提交包\]\(HACKATHON\.md\)。', ''
    $pilot = $pilot -replace '(?m)^\*\*源码开发版\*\*[^\r\n]*\r?\n', ''
    $pilot.Replace('../public/demo/field-cases/sources.json', '../app/demo/field-cases/sources.json') |
        Set-Content -LiteralPath (Join-Path $docs 'PILOT.md') -Encoding utf8
    Copy-Item -LiteralPath (Join-Path $project 'docs/pilot-results-template.csv') -Destination $docs
    Copy-Item -LiteralPath (Join-Path $project 'docs/设备验收清单示例.csv') -Destination $docs

    $archive = Join-Path $scratch 'package.zip'
    Compress-Archive -LiteralPath $bundle -DestinationPath $archive -CompressionLevel Optimal
    New-Item -ItemType Directory -Path (Split-Path -Parent $destination) -Force | Out-Null
    Move-Item -LiteralPath $archive -Destination $destination -Force
    Get-FileHash -LiteralPath $destination -Algorithm SHA256
} finally {
    $absoluteScratch = (Resolve-Path -LiteralPath $scratch).Path
    $temp = [IO.Path]::GetFullPath([IO.Path]::GetTempPath()).TrimEnd([IO.Path]::DirectorySeparatorChar)
    if ((Split-Path -Parent $absoluteScratch) -eq $temp -and (Split-Path -Leaf $absoluteScratch) -like 'visionops-pilot-*') {
        Remove-Item -LiteralPath $absoluteScratch -Recurse -Force
    }
}
