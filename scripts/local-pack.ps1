# Import the user's free surface scans without changing any source archives.
$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.IO.Compression.FileSystem
$root=Split-Path $PSScriptRoot
$originals=Join-Path $root '3d model hunt-sarvesh'
$work=New-Item -ItemType Directory -Path (Join-Path $root '.tools/sarvesh-materials') -Force
$output=New-Item -ItemType Directory -Path (Join-Path $root 'public/surface') -Force
$records=@()
$channels=[ordered]@{
    Asphalt031=@('Color','Pale bitumen in the maintenance strips and shoulders.')
    Asphalt033=@('AmbientOcclusion','Fine aggregate cavity mask on the driving lanes.')
    Concrete049=@('Color','Exposed aggregate on bridge piers and decks.')
    Road012A=@('Roughness','Localized road roughness and wet film variation.')
}
foreach ($id in $channels.Keys) {
    $name="${id}_2K-JPG"
    $zip=Join-Path $originals "$name.zip"
    $channel=$channels[$id][0]
    $entry="${name}_${channel}.jpg"
    $source=Join-Path $work.FullName $entry
    $archive=[IO.Compression.ZipFile]::OpenRead($zip)
    try {
        $selected=$archive.GetEntry($entry)
        if (!$selected -or $selected.Length -gt 15000000) {throw "Unexpected image $entry"}
        [IO.Compression.ZipFileExtensions]::ExtractToFile($selected,$source,$true)
    } finally { $archive.Dispose() }
    $dest=Join-Path $output.FullName "$id.webp"
    & ffmpeg -v error -y -i $source -vf 'scale=1024:1024:flags=lanczos' -c:v libwebp -quality 92 -compression_level 6 $dest
    if ($LASTEXITCODE -ne 0) {throw "Could not convert $id"}
    $records+=[ordered]@{
        file="surface/$id.webp"
        title="$id / $channel"
        author="ambientCG"
        source="https://ambientcg.com/view?id=$id"
        url="https://ambientcg.com/get?file=$name.zip"
        sourceSha256=(Get-FileHash -LiteralPath $zip).Hash.ToLower()
        archiveEntry=$entry
        license="CC0-1.0"
        licenseUrl="https://docs.ambientcg.com/license/"
        modifications="User-supplied 2K JPG converted to 1K WebP. "+$channels[$id][1]
        sha256=(Get-FileHash -LiteralPath $dest).Hash.ToLower()
    }
}
$originalHDR=Join-Path $originals 'cloudy_cliffside_road_2k.hdr'
if ((Get-FileHash -LiteralPath $originalHDR -Algorithm MD5).Hash -ne '347AC49C3B5E2B793A98AD8802559B19') { throw 'Panorama does not match the published Poly Haven file' }
Copy-Item -LiteralPath $originalHDR -Destination (Join-Path $output.FullName 'overcast.hdr')
$records+=[ordered]@{
    file="surface/overcast.hdr"
    title="Cloudy Cliffside Road"
    author="Greg Zaal / Poly Haven"
    source="https://polyhaven.com/a/cloudy_cliffside_road"
    url="https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/2k/cloudy_cliffside_road_2k.hdr"
    license="CC0-1.0"
    licenseUrl="https://polyhaven.com/license"
    modifications="User-supplied radiance map. Runtime sky remapping and environmental lighting."
    sha256=(Get-FileHash -LiteralPath $originalHDR).Hash.ToLower()
}
$records | ConvertTo-Json -Depth 4 | Set-Content -Encoding utf8NoBOM -LiteralPath (Join-Path $root 'assets/local-pack.json')
