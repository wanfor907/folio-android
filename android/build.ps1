#requires -Version 7.0
[CmdletBinding()]
param(
    [string]$AndroidProject = $PSScriptRoot,
    [string]$FolioRoot = (Join-Path $PSScriptRoot '../folio'),
    [string]$SdkRoot = (Join-Path $PSScriptRoot '../toolchain'),
    [string]$JdkRoot = 'C:/Program Files/Java/jdk-17',
    [string]$BuildRoot = (Join-Path $PSScriptRoot '../qa-work/build'),
    [string]$OutputApk,
    [string]$SigningDirectory = (Join-Path $HOME '.android/folio-local')
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $false
chcp 65001 > $null

function Invoke-BuildTool {
    param([string]$Executable, [string[]]$Arguments)

    & $Executable @Arguments
    if ($LASTEXITCODE -ne 0) {
        throw "$(Split-Path -Leaf $Executable) 执行失败，退出码 $LASTEXITCODE。"
    }
}

function Invoke-SigningTool {
    param([string]$Executable, [string[]]$Arguments, [securestring]$Password)

    # 口令仅传给需要它的子进程，在启动后立即释放父进程中的环境变量副本。
    $startInfo = [System.Diagnostics.ProcessStartInfo]::new($Executable)
    $startInfo.UseShellExecute = $false
    foreach ($argument in $Arguments) {
        $startInfo.ArgumentList.Add($argument)
    }
    $startInfo.Environment['FOLIO_KEY_PASSWORD'] = [System.Net.NetworkCredential]::new('', $Password).Password
    try {
        $process = [System.Diagnostics.Process]::Start($startInfo)
    }
    finally {
        [void]$startInfo.Environment.Remove('FOLIO_KEY_PASSWORD')
    }
    try {
        $process.WaitForExit()
        if ($process.ExitCode -ne 0) {
            throw "$(Split-Path -Leaf $Executable) 的签名操作失败，退出码 $($process.ExitCode)。"
        }
    }
    finally {
        $process.Dispose()
    }
}

function Initialize-SigningIdentity {
    param([string]$Directory, [string]$Keytool)

    $keyPath = Join-Path $Directory 'release.p12'
    $passwordPath = Join-Path $Directory 'release-password.dpapi'
    if (Test-Path -LiteralPath $Directory) {
        if (!(Test-Path -LiteralPath $keyPath -PathType Leaf) -or
            !(Test-Path -LiteralPath $passwordPath -PathType Leaf)) {
            throw "本地签名材料不完整。请检查 $Directory。"
        }
        return
    }

    # 两份签名材料一起发布，避免失败或并发构建留下半套身份。
    $parent = Split-Path -Parent $Directory
    [void][System.IO.Directory]::CreateDirectory($parent)
    $staging = Join-Path $parent ('.folio-signing-' + [guid]::NewGuid().ToString('N'))
    [void][System.IO.Directory]::CreateDirectory($staging)
    $stagedKey = Join-Path $staging 'release.p12'
    $stagedPassword = Join-Path $staging 'release-password.dpapi'
    try {
        $userSid = [System.Security.Principal.WindowsIdentity]::GetCurrent().User
        $acl = [System.Security.AccessControl.DirectorySecurity]::new()
        $acl.SetAccessRuleProtection($true, $false)
        $acl.AddAccessRule([System.Security.AccessControl.FileSystemAccessRule]::new(
            $userSid, 'FullControl', 'ContainerInherit,ObjectInherit', 'None', 'Allow'))
        Set-Acl -LiteralPath $staging -AclObject $acl

        $randomBytes = [System.Security.Cryptography.RandomNumberGenerator]::GetBytes(32)
        try {
            $password = ConvertTo-SecureString -String ([Convert]::ToHexString($randomBytes)) -AsPlainText -Force
        }
        finally {
            [Array]::Clear($randomBytes)
        }
        try {
            ConvertFrom-SecureString -SecureString $password |
                Set-Content -LiteralPath $stagedPassword -Encoding utf8NoBOM -NoNewline
            Invoke-SigningTool $Keytool @(
                '-J-Duser.language=en', '-J-Duser.country=US', '-genkeypair', '-noprompt',
                '-keystore', $stagedKey, '-storetype', 'PKCS12',
                '-storepass:env', 'FOLIO_KEY_PASSWORD', '-alias', 'folio-local',
                '-keyalg', 'RSA', '-keysize', '3072', '-sigalg', 'SHA256withRSA',
                '-validity', '10000', '-dname', 'CN=Folio Local Android'
            ) $password
        }
        finally {
            $password.Dispose()
        }
        [System.IO.Directory]::Move($staging, $Directory)
    }
    finally {
        if ([System.IO.Directory]::Exists($staging)) {
            [System.IO.File]::Delete($stagedKey)
            [System.IO.File]::Delete($stagedPassword)
            [System.IO.Directory]::Delete($staging)
        }
    }
}

function Get-ApkSigner {
    param([string]$Apk)

    # 把验证范围扩到 Android 7，确认系统会使用的 v2 签名也实际有效。
    $verify = (Invoke-BuildTool $java @('-jar', $apksignerJar, 'verify', '--min-sdk-version', '24',
        '--verbose', '--print-certs', $Apk)) -join "`n"
    if ($verify -notmatch '(?m)^Verified using v2 scheme .*: true\s*$' -or
        $verify -notmatch '(?m)^Verified using v3 scheme .*: true\s*$') {
        throw "APK 缺少有效的 v2 或 v3 签名。$Apk"
    }
    $signer = [regex]::Match($verify, '(?m)^Signer #1 certificate SHA-256 digest: ([0-9a-fA-F]{64})\s*$')
    if (!$signer.Success -or $verify -notmatch '(?m)^Number of signers: 1\s*$') {
        throw "无法确认 APK 的单一签名证书。$Apk"
    }
    $signer.Groups[1].Value
}

function Get-Changelog {
    param([string]$Path, [string]$VersionName, [string]$VersionCode)

    try {
        $json = Get-Content -LiteralPath $Path -Raw -Encoding utf8NoBOM
        $document = [System.Text.Json.JsonDocument]::Parse($json)
    }
    catch {
        throw "无法读取或解析更新日志 $Path。$($_.Exception.Message)"
    }
    try {
        $releases = $document.RootElement
        if ($releases.ValueKind -ne 'Array' -or $releases.GetArrayLength() -eq 0) {
            throw 'changelog.json 必须是非空的版本记录数组。'
        }
        $versions = [System.Collections.Generic.HashSet[string]]::new([System.StringComparer]::Ordinal)
        $previousCode = [long]::MaxValue
        $index = 0
        foreach ($release in $releases.EnumerateArray()) {
            $index++
            $entry = "changelog.json 第 $index 条记录"
            if ($release.ValueKind -ne 'Object') { throw "$entry 必须是对象。" }
            $fields = @($release.EnumerateObject() | ForEach-Object Name)
            if ($fields.Count -ne 5 -or @('version', 'code', 'date', 'zh-CN', 'en' |
                    Where-Object { $_ -cnotin $fields }).Count) {
                throw "$entry 必须各含一个 version、code、date、zh-CN 和 en 字段。"
            }

            $version = $release.GetProperty('version')
            if ($version.ValueKind -ne 'String' -or
                $version.GetString() -cnotmatch '\A[0-9]+\.[0-9]+\.[0-9]+(?:-local\.[1-9][0-9]*)?\z' -or
                !$versions.Add($version.GetString())) {
                throw "$entry 的 version 格式无效或与其他记录重复。"
            }
            $code = 0
            $codeValue = $release.GetProperty('code')
            if ($codeValue.ValueKind -ne 'Number' -or !$codeValue.TryGetInt32([ref]$code) -or
                $code -le 0 -or $code -ge $previousCode) {
                throw "$entry 的 code 必须是正整数，且按版本代码严格倒序排列。"
            }
            $previousCode = $code
            if ($index -eq 1 -and ($version.GetString() -cne $VersionName -or [string]$code -cne $VersionCode)) {
                throw "请在 changelog.json 首条记录填写安卓清单的版本 $VersionName（versionCode $VersionCode）。"
            }

            $date = $release.GetProperty('date')
            $parsedDate = [datetime]::MinValue
            if ($date.ValueKind -ne 'String' -or ![datetime]::TryParseExact($date.GetString(), 'yyyy-MM-dd',
                    [System.Globalization.CultureInfo]::InvariantCulture, [System.Globalization.DateTimeStyles]::None,
                    [ref]$parsedDate)) {
                throw "$entry 的 date 必须是有效日期，格式为 YYYY-MM-DD。"
            }
            foreach ($language in 'zh-CN', 'en') {
                $notes = $release.GetProperty($language)
                if ($notes.ValueKind -ne 'Array' -or $notes.GetArrayLength() -eq 0) {
                    throw "$entry 的 $language 必须包含至少一条更新说明。"
                }
                foreach ($note in $notes.EnumerateArray()) {
                    if ($note.ValueKind -ne 'String' -or [string]::IsNullOrWhiteSpace($note.GetString())) {
                        throw "$entry 的 $language 含有空白或非文本更新说明。"
                    }
                }
            }
            if ($release.GetProperty('zh-CN').GetArrayLength() -ne $release.GetProperty('en').GetArrayLength()) {
                throw "$entry 的中文和英文更新说明条数必须一致。"
            }
            if ($index -eq 1) {
                $latest = @{
                    version = $version.GetString()
                    code = $code
                    date = $date.GetString()
                    'zh-CN' = @(foreach ($note in $release.GetProperty('zh-CN').EnumerateArray()) { $note.GetString() })
                    en = @(foreach ($note in $release.GetProperty('en').EnumerateArray()) { $note.GetString() })
                }
            }
        }
        [pscustomobject]@{
            Script = "window.folioReleases = $($releases.GetRawText());`n"
            Latest = $latest
        }
    }
    finally {
        $document.Dispose()
    }
}

$AndroidProject = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($AndroidProject)
$FolioRoot = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($FolioRoot)
$SdkRoot = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($SdkRoot)
$JdkRoot = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($JdkRoot)
$BuildRoot = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($BuildRoot)
$manifest = Join-Path $AndroidProject 'AndroidManifest.xml'
$package = ([xml](Get-Content -LiteralPath $manifest -Raw -Encoding utf8NoBOM)).manifest
$versionName = $package.versionName
$versionCode = $package.versionCode
if ($versionName -notmatch '^\d+\.\d+\.\d+$' -or $versionCode -notmatch '^[1-9]\d*$') {
    throw '请在安卓清单中设置三段式版本号与正整数版本代码。'
}
$changelog = Get-Changelog (Join-Path $AndroidProject 'changelog.json') $versionName $versionCode
if (!$OutputApk) { $OutputApk = Join-Path $AndroidProject "../output/Folio-$versionName.apk" }
$OutputApk = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($OutputApk)
$SigningDirectory = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($SigningDirectory)

$aapt2 = Join-Path $SdkRoot 'build-tools/36.0.0/aapt2.exe'
$zipalign = Join-Path $SdkRoot 'build-tools/36.0.0/zipalign.exe'
$d8Jar = Join-Path $SdkRoot 'build-tools/36.0.0/lib/d8.jar'
$apksignerJar = Join-Path $SdkRoot 'build-tools/36.0.0/lib/apksigner.jar'
$androidJar = Join-Path $SdkRoot 'platforms/android-36/android.jar'
$javac = Join-Path $JdkRoot 'bin/javac.exe'
$java = Join-Path $JdkRoot 'bin/java.exe'
$keytool = Join-Path $JdkRoot 'bin/keytool.exe'
$cover = Join-Path $FolioRoot 'icons/icon-512.png'
$webAssets = 'android.js', 'android.css', 'display.js', 'preferences.js', 'locale.js'

foreach ($file in @($aapt2, $zipalign, $d8Jar, $apksignerJar, $androidJar, $javac, $java, $keytool,
        $manifest, $cover) + @($webAssets | ForEach-Object { Join-Path $AndroidProject "web/$_" })) {
    if (!(Test-Path -LiteralPath $file -PathType Leaf)) {
        throw "构建所需的文件不存在。$file"
    }
}

$build = Join-Path $BuildRoot ('folio-' + [guid]::NewGuid().ToString('N'))
$res = Join-Path $build 'res'
$classes = Join-Path $build 'classes'
$dex = Join-Path $build 'dex'
foreach ($directory in @($build, $classes, $dex)) {
    [void][System.IO.Directory]::CreateDirectory($directory)
}
Write-Host "构建目录 $build"
Copy-Item -LiteralPath (Join-Path $AndroidProject 'res') -Destination $res -Recurse
$drawable = Join-Path $res 'drawable-nodpi'
[void][System.IO.Directory]::CreateDirectory($drawable)
[System.IO.File]::Copy($cover, (Join-Path $drawable 'cover.png'), $true)

$compiledResources = Join-Path $build 'compiled.zip'
$unsignedApk = Join-Path $build 'unsigned.apk'
Invoke-BuildTool $aapt2 @('compile', '--dir', $res, '-o', $compiledResources)
Invoke-BuildTool $aapt2 @('link', '-o', $unsignedApk, '-I', $androidJar, '--manifest', $manifest, $compiledResources)

$javaSources = @(Get-ChildItem -LiteralPath (Join-Path $AndroidProject 'src') -Filter '*.java' -File -Recurse |
    ForEach-Object FullName)
if (!$javaSources.Count) {
    throw '安卓工程缺少 Java 源文件。'
}
Invoke-BuildTool $javac (@('-J-Duser.language=en', '-J-Duser.country=US', '--release', '8',
    '-encoding', 'UTF-8', '-classpath', $androidJar, '-d', $classes) + $javaSources)
$compiledClasses = @(Get-ChildItem -LiteralPath $classes -Filter '*.class' -File -Recurse | ForEach-Object FullName)
Invoke-BuildTool $java (@('-cp', $d8Jar, 'com.android.tools.r8.D8', '--min-api', '29', '--lib', $androidJar,
    '--output', $dex) + $compiledClasses)

# 只在打包副本中插入安卓桥接入口和调整绘图方式，保留上游原文件。
$utf8 = [System.Text.UTF8Encoding]::new($false, $true)
$originalIndex = $utf8.GetString([System.IO.File]::ReadAllBytes((Join-Path $FolioRoot 'index.html')))
# 上游更换 importmap 时明确中止，避免生成一个能安装、但会被内容安全策略拦住的空白书架。
$importMap = [regex]::Matches($originalIndex, '(?s)<script type="importmap">(.*?)</script>')
if ($importMap.Count -ne 1) { throw '无法确定 Folio 的模块映射，请核对上游 index.html。' }
$mapBytes = $utf8.GetBytes($importMap[0].Groups[1].Value.Replace("`r`n", "`n"))
$mapDigest = [Convert]::ToBase64String([System.Security.Cryptography.SHA256]::HashData($mapBytes))
$clientPath = Join-Path $AndroidProject 'src/io/github/proclus381/folio/local/LibraryClient.java'
$clientSource = Get-Content -LiteralPath $clientPath -Raw -Encoding utf8NoBOM
if (!$clientSource.Contains("'sha256-$mapDigest'")) { throw '上游模块映射已变更，请核对本地内容安全策略。' }
$head = [regex]::Matches($originalIndex, '</head>', [System.Text.RegularExpressions.RegexOptions]::IgnoreCase)
if ($head.Count -ne 1) {
    throw '无法在上游 index.html 中定位唯一的 head 结束标签。'
}
$androidHead = @'
  <link rel="stylesheet" href="android.css">
  <script src="changelog.js"></script>
  <script src="preferences.js"></script>
  <script src="locale.js" defer></script>
  <script src="android.js" defer></script>
'@
$androidIndex = $originalIndex.Insert($head[0].Index, $androidHead + "`n")
$indexCopy = Join-Path $build 'index.html'
[System.IO.File]::WriteAllText($indexCopy, $androidIndex, $utf8)
$changelogCopy = Join-Path $build 'changelog.js'
[System.IO.File]::WriteAllText($changelogCopy, $changelog.Script, $utf8)

$webCopies = & (Join-Path $AndroidProject 'prepare-web.ps1') -FolioRoot $FolioRoot -Build $build

$zipFiles = [System.Collections.Generic.Dictionary[string,string]]::new([System.StringComparer]::Ordinal)
foreach ($name in @('manifest.webmanifest', 'COPYRIGHT', 'LICENSE')) {
    $zipFiles.Add("assets/web/$name", (Join-Path $FolioRoot $name))
}
$zipFiles.Add('assets/web/index.html', $indexCopy)
$zipFiles.Add('assets/web/changelog.js', $changelogCopy)
foreach ($name in $webAssets) {
    $zipFiles.Add("assets/web/$name", (Join-Path $AndroidProject "web/$name"))
}
foreach ($name in @('assets', 'css', 'fonts', 'icons', 'js', 'vendor')) {
    $source = Join-Path $FolioRoot $name
    foreach ($file in (Get-ChildItem -LiteralPath $source -File -Recurse -Force)) {
        $relative = [System.IO.Path]::GetRelativePath($FolioRoot, $file.FullName).Replace('\', '/')
        if ($relative -match '(^|/)\.git(?:/|$)' -or $file.Attributes.HasFlag([System.IO.FileAttributes]::ReparsePoint)) {
            throw "网络资源目录含有不应打包的文件。$($file.FullName)"
        }
        $inputFile = if ($webCopies.ContainsKey($relative)) { $webCopies[$relative] } else { $file.FullName }
        $zipFiles.Add("assets/web/$relative", $inputFile)
    }
}
foreach ($file in (Get-ChildItem -LiteralPath $dex -Filter '*.dex' -File)) {
    $zipFiles.Add($file.Name, $file.FullName)
}
if (!$zipFiles.ContainsKey('classes.dex')) {
    throw 'D8 未生成 classes.dex。'
}

$archive = [System.IO.Compression.ZipFile]::Open($unsignedApk, [System.IO.Compression.ZipArchiveMode]::Update)
try {
    foreach ($entry in $zipFiles.GetEnumerator()) {
        [void][System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile(
            $archive, $entry.Value, $entry.Key, [System.IO.Compression.CompressionLevel]::Optimal)
    }
}
finally {
    $archive.Dispose()
}

$alignedApk = Join-Path $build 'aligned.apk'
$signedApk = Join-Path $build 'signed.apk'
Invoke-BuildTool $zipalign @('-P', '16', '4', $unsignedApk, $alignedApk)

Initialize-SigningIdentity $SigningDirectory $keytool
$key = Join-Path $SigningDirectory 'release.p12'
$password = Get-Content -LiteralPath (Join-Path $SigningDirectory 'release-password.dpapi') -Raw -Encoding utf8NoBOM |
    ConvertTo-SecureString
try {
    Invoke-SigningTool $java @(
        '-jar', $apksignerJar, 'sign', '--ks', $key, '--ks-type', 'PKCS12', '--ks-key-alias', 'folio-local',
        '--ks-pass', 'env:FOLIO_KEY_PASSWORD', '--v1-signing-enabled', 'false',
        '--v2-signing-enabled', 'true', '--v3-signing-enabled', 'true', '--v4-signing-enabled', 'false',
        '--out', $signedApk, $alignedApk
    ) $password
}
finally {
    $password.Dispose()
}

Invoke-BuildTool $zipalign @('-c', '-P', '16', '4', $signedApk)
$signerSha256 = Get-ApkSigner $signedApk
$badging = (Invoke-BuildTool $aapt2 @('dump', 'badging', $signedApk)) -join "`n"
if ($badging -notmatch "(?m)^package: name='io\.github\.proclus381\.folio\.local' versionCode='$versionCode' versionName='$([regex]::Escape($versionName))'(?: |$)" -or
    $badging -notmatch "(?m)^minSdkVersion:'29'\s*$" -or $badging -notmatch "(?m)^targetSdkVersion:'36'\s*$") {
    throw 'APK 清单中的包名、版本号或 SDK 级别不符合预期。'
}

$archive = [System.IO.Compression.ZipFile]::OpenRead($signedApk)
try {
    $entries = [System.Collections.Generic.HashSet[string]]::new([System.StringComparer]::Ordinal)
    foreach ($entry in $archive.Entries) {
        if (!$entries.Add($entry.FullName)) {
            throw "APK 中存在重复路径。$($entry.FullName)"
        }
        if ($entry.FullName.StartsWith('assets/', [System.StringComparison]::Ordinal) -and !$zipFiles.ContainsKey($entry.FullName)) {
            throw "APK 中包含计划之外的资源。$($entry.FullName)"
        }
    }
    foreach ($file in $zipFiles.GetEnumerator()) {
        $entry = $archive.GetEntry($file.Key)
        if ($null -eq $entry) {
            throw "APK 缺少预期资源。$($file.Key)"
        }
        $stream = $entry.Open()
        try {
            $expected = (Get-FileHash -LiteralPath $file.Value -Algorithm SHA256).Hash
            if ((Get-FileHash -InputStream $stream -Algorithm SHA256).Hash -ne $expected) {
                throw "APK 内文件的 SHA-256 与构建输入不一致。$($file.Key)"
            }
        }
        finally {
            $stream.Dispose()
        }
    }
}
finally {
    $archive.Dispose()
}

$replaceOutput = [System.IO.File]::Exists($OutputApk)
if ($replaceOutput) {
    $oldBadging = (Invoke-BuildTool $aapt2 @('dump', 'badging', $OutputApk)) -join "`n"
    if ($oldBadging -notmatch "(?m)^package: name='io\.github\.proclus381\.folio\.local' " -or
        (Get-ApkSigner $OutputApk) -ne $signerSha256) {
        throw "目标文件与本地 Folio APK 签名身份不匹配。$OutputApk"
    }
}

$apkSha256 = (Get-FileHash -LiteralPath $signedApk -Algorithm SHA256).Hash
$outputDirectory = Split-Path -Parent $OutputApk
$feedPath = $null
$feedStaging = $null
if ([System.IO.Path]::GetFileName($OutputApk) -ceq "Folio-$versionName.apk") {
    $apkSize = [System.IO.FileInfo]::new($signedApk).Length
    if ($apkSize -le 0 -or $apkSize -gt 256MB) {
        throw '正式 APK 的大小必须在 1 字节到 256 MiB 之间。'
    }
    $feedJson = [ordered]@{
        package = $package.GetAttribute('package')
        version = $changelog.Latest.version
        code = $changelog.Latest.code
        date = $changelog.Latest.date
        size = $apkSize
        sha256 = $apkSha256.ToLowerInvariant()
        'zh-CN' = $changelog.Latest['zh-CN']
        en = $changelog.Latest.en
    } | ConvertTo-Json -Depth 3 -Compress
    if ($utf8.GetByteCount($feedJson) -gt 65536) {
        throw '更新清单不能超过 65536 字节。'
    }
    $feedPath = Join-Path $outputDirectory 'folio-update.json'
    $feedStaging = Join-Path $outputDirectory ('.folio-update-' + [guid]::NewGuid().ToString('N') + '.json')
}
[void][System.IO.Directory]::CreateDirectory($outputDirectory)
$publishStaging = Join-Path $outputDirectory ('.folio-publish-' + [guid]::NewGuid().ToString('N') + '.apk')
$publishLock = $null
try {
    [System.IO.File]::Copy($signedApk, $publishStaging)
    if ((Get-FileHash -LiteralPath $publishStaging -Algorithm SHA256).Hash -ne $apkSha256) {
        throw 'APK 发布副本的 SHA-256 校验失败。'
    }
    if ($feedStaging) {
        [System.IO.File]::WriteAllText($feedStaging, $feedJson, $utf8)
        # 同一目录只允许一个构建替换正式 APK 和清单，防止不同构建交错写入。
        $publishLock = [System.IO.FileStream]::new((Join-Path $outputDirectory '.folio-update.lock'),
            [IO.FileMode]::CreateNew, [IO.FileAccess]::Write, [IO.FileShare]::None, 4096, [IO.FileOptions]::DeleteOnClose)
    }
    [System.IO.File]::Move($publishStaging, $OutputApk, $replaceOutput)
    if ($feedStaging) {
        [System.IO.File]::Move($feedStaging, $feedPath, $true)
    }
}
finally {
    if ($publishLock) { $publishLock.Dispose() }
    [System.IO.File]::Delete($publishStaging)
    if ($feedStaging) {
        [System.IO.File]::Delete($feedStaging)
    }
}

[pscustomobject]@{
    APK = $OutputApk
    SHA256 = $apkSha256
    SignerSHA256 = $signerSha256
    VerifiedFiles = $zipFiles.Count
    Feed = $feedPath
}
