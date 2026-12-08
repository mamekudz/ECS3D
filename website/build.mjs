import {installers, preferredPackage} from "./packages.mjs";
import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";

export const SITE = "https://mamekudz.github.io/ECS3D/";
export const REPO = "https://github.com/mamekudz/ECS3D";
export const DIST = path.join(import.meta.dirname, "dist");
const ROOT = path.dirname(import.meta.dirname);
const LOCALES = ["en-US", "de-DE", "es-ES", "fr-FR", "ja-JP", "ko-KR", "ru-RU", "zh-CN"];
const read = file => JSON.parse(fs.readFileSync(path.join(ROOT, file), "utf8"));
const SOURCE = read("website/en-US.src.json");
const VERSION = read("package.json").version;
const DOWNLOAD = REPO + "/releases/download/v" + VERSION + "/ECS3D-v" + VERSION + ".zip";
const SETUP = DOWNLOAD.replace(/\.zip$/, "-Windows-x64-Setup.exe");
const route = locale => locale === "en-US" ? "" : locale.slice(0, 2) + "/";
const escape = value => value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll('"', "&quot;");
const fields = Object.entries(SOURCE);
const features = [
    "alignHighlight","batchHighlight","perspectiveHighlight","convergenceHighlight","timeHighlight","syncHighlight","depthHighlight","colorHighlight",
    "lensHighlight","motionHighlight","cropHighlight","qualityHighlight","inspectionHighlight",
    "windowHighlight","monitorHighlight","outputHighlight","nativeHighlight","accessHighlight"
];
const releasesUrl = REPO+"/releases";
const directDownloads = process.env.ECS3D_RELEASE_UNAVAILABLE !== "1";

function releaseHighlights(locale,heading) {
    const release = read("RELEASES.json").find(r =>
        [r.main,r.minor,r.revision].join(".")+(r.beta?"-beta":"") === VERSION);
    assert(release?.info?.length,"Missing release highlights for "+VERSION);
    const messages = read("i18x/gulp/"+locale+".json");
    const bullets = release.info.map(key =>
        "- "+(messages[key] || key.replace(/<context=.*$/, "")));
    return [heading+" ["+"ECS3D v"+VERSION+"]("+REPO+"/releases/tag/v"+VERSION+")",
        "",...bullets].join("\n");
}

function readmeHighlights(locale,t) {
    const anchor = "evolution-"+locale;
    const list = keys => keys.map(key=>"- "+t[key]+(key==="alignHighlight"
        ? " ["+t.evolutionTitle+"](#"+anchor+")" : "")).join("\n");
    return [
        "<!-- highlights "+locale+" -->",
        ...(locale==="en-US" ? [] : [releaseHighlights(locale,"### "+t.highlights+" ·")]),
        "### "+t.quickStart,
        t.quickPair,
        t.quickReview,
        t.monitorGuide,
        t.quickOptions,
        t.quickTracking,
        "**"+t.manualWorkflow+"**",
        t.quickManual,
        "**"+t.batchTitle+"**",
        t.quickBatch,
        "### "+t.highlights,
        list(features),
        '<a name="'+anchor+'"></a>',
        "### "+t.evolutionTitle,
        t.evolutionPoints,
        t.evolutionScore,
        t.evolutionSelection,
        "#### "+t.goalTitle,
        t.goalExample,
        t.shotWorkflow,
        t.sync,
        t.calibration,
        t.depthLab,
        "<!-- end highlights "+locale+" -->"
    ].join("\n\n");
}

function _Catalog(locale, update) {
    const file = "i18x/website/" + locale + ".json";
    const previous = read(file);
    const catalog = {};
    const messages = {};
    for (const [key, english] of fields) {
        const id = english + '<context="website ' + key + '"/>';
        catalog[id] = locale === "en-US" ? english : previous[id] || "";
        messages[key] = catalog[id];
    }
    if (update) {
        // Keep previous translations available until the replacement has been reviewed.
        for (const [id, value] of Object.entries(previous)) {
            if (!(id in catalog) && Object.values(catalog).includes("")) catalog[id] = value;
        }
        fs.writeFileSync(path.join(ROOT, file), JSON.stringify(catalog, null, "\t") + "\n");
    }
    else assert.deepEqual(previous, catalog, file + " needs websiteTranslations");
    return messages;
}

export function UpdateTranslations() {
    const file = path.join(ROOT,"README.md");
    const original = fs.readFileSync(file,"utf8");
    const newline = original.includes("\r\n") ? "\r\n" : "\n";
    const header = releaseHighlights("en-US","## Release highlights ·");
    let markdown = original.replace(/<!-- current release -->[\s\S]*?<!-- end current release -->/,
        () => ("<!-- current release -->\n\n"+header+"\n\n<!-- end current release -->").replaceAll("\n",newline));
    for (const locale of LOCALES) {
        const t = _Catalog(locale,true);
        if (![t.highlights,...features.map(k=>t[k])].every(Boolean)) continue;
        const start = markdown.indexOf("<!-- highlights "+locale+" -->");
        const endMarker = "<!-- end highlights "+locale+" -->";
        const end = markdown.indexOf(endMarker,start);
        assert(start>=0 && end>start,"Missing README highlights markers for "+locale);
        markdown = markdown.slice(0,start)+readmeHighlights(locale,t).replaceAll("\n",newline)+markdown.slice(end+endMarker.length);
    }
    // GitHub treats text on the HTML comment line as raw HTML.
    // Accept both the old inline layout and the separate Markdown paragraph.
    markdown=markdown.replace(/<!-- download ([^>\r\n]+) -->[ \t]*(?:\r?\n\r?\n)?\*\*\[[^\r\n]*/g,(_,label)=>{
        const prefix="<!-- download "+label+" -->"+newline+newline;
        return prefix+"**["+label+" · ECS3D "+VERSION+" (ZIP)]("+DOWNLOAD+")**"+
            (SETUP ? " · [Windows x64 Setup (EXE)]("+SETUP+")" : "");
    });
    if (markdown!==original) fs.writeFileSync(file,markdown);
}

function _Write(file, content) {
    const target = path.join(DIST, file);
    fs.mkdirSync(path.dirname(target), {recursive:true});
    fs.writeFileSync(target, content);
}

export function Sitemap() {
    const urls = LOCALES.map(locale => "  <url><loc>" + SITE + route(locale) + "</loc></url>");
    _Write("sitemap.xml", ['<?xml version="1.0" encoding="UTF-8"?>',
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">', ...urls, "</urlset>", ""].join("\n"));
    _Write("robots.txt", "User-agent: *\nAllow: /ECS3D/\nSitemap: " + SITE + "sitemap.xml\n");
}

function _Page(locale, translations, localPackages, available) {
    const raw = translations[locale];
    const t = Object.fromEntries(Object.entries(raw).map(([key,value]) => [key,escape(value)]));
    t.historyA = t.historyA.replace("AE S3D", '<a href="https://github.com/mamekudz/AES3D">AE S3D</a>');
    const highlights = keys => keys.map(key=>{
        const link = key==="alignHighlight" ? ` <a href="#evolution">${escape(t.evolutionTitle)}</a>` : "";
        return `<li>${t[key]}${link}</li>`;
    }).join("\n");
    const url = SITE + route(locale);
    const base = route(locale) ? "../" : "./";
    const title = "ECS3D – " + t.title;
    const image = SITE + "social-preview.jpg";
    const schema = {
        "@context":"https://schema.org", "@graph":[
            {"@type":"SoftwareApplication", "@id":SITE+"#software", name:"ECS3D",
                url:SITE, alternateName:"EffectCraft Stereo 3D", description:raw.title+". "+raw.summary,
                softwareVersion:VERSION, operatingSystem:["Windows","macOS","Linux"],
                softwareHelp:{"@type":"CreativeWork",name:raw.manuals+" · "+raw.language,
                    inLanguage:locale,url:SITE+"manual/"+locale+".pdf"},
                screenshot:[SITE+"before.webp",SITE+"after.webp",SITE+"effectcraft.webp"],
                applicationCategory:"MultimediaApplication", softwareRequirements:"EffectCraft",
                author:{"@type":"Person",name:"Meinolf Amekudzi"}, image, sameAs:REPO,
                downloadUrl:directDownloads ? DOWNLOAD : releasesUrl, inLanguage:LOCALES, featureList:features.map(key=>raw[key])},
            {"@type":"SoftwareSourceCode",name:"ECS3D",codeRepository:REPO,
                targetProduct:{"@id":SITE+"#software"},programmingLanguage:["Rust","JavaScript"]},
            {"@type":"WebPage",url,inLanguage:locale,name:"ECS3D – "+raw.title,about:{"@id":SITE+"#software"}},
            ...(url===SITE ? [] : [{"@type":"BreadcrumbList",itemListElement:[
                {"@type":"ListItem",position:1,name:"ECS3D",item:SITE},
                {"@type":"ListItem",position:2,name:raw.language,item:url}]}])
        ]
    };
    const download = localPackages ? base + localPackages.zip : DOWNLOAD;
    const setup = localPackages ? base + localPackages.exe : SETUP;
    const direct = localPackages || directDownloads;
    const releaseLink = '<a href="'+releasesUrl+'">GitHub Releases</a>';
    const packages = [{key:"zip",url:download,title:"ECS3D · WASM",format:"ZIP"}];
    for (const [key,[suffix,title,format]] of Object.entries(installers)) {
        if (!(localPackages ? localPackages[key] : available.includes(key))) continue;
        const url = localPackages ? base+localPackages[key] : DOWNLOAD.slice(0,-4)+suffix;
        packages.push({key,url,title,format});
    }
    const cards = packages.map(({key,url,title,format}) =>
        '<a data-package="'+key+'" href="'+url+'"><b>'+title+'</b><span>'+t.download+' · '+format+'</span></a>');
    const primary = direct ? download : releasesUrl;
    const alternate = [...LOCALES,"x-default"].map(code =>
        `<link rel="alternate" hreflang="${code}" href="${SITE}${code==="x-default"?"":route(code)}">`).join("\n");
    const verification = [["google-site-verification",process.env.GOOGLE_SITE_VERIFICATION],["msvalidate.01",process.env.BING_SITE_VERIFICATION]]
        .filter(([,token])=>token).map(([name,token])=>`<meta name="${name}" content="${escape(token)}">`).join("\n");
    const languages = LOCALES.map(code=>`<a lang="${code}" hreflang="${code}" href="${base}${route(code)}">${escape(translations[code].language)}</a>`).join("\n");
    const manuals = LOCALES.map(code=>`<div><b lang="${code}">${escape(translations[code].language)}</b>
        <a hreflang="${code}" href="${base}manual/${code}.pdf">PDF</a> · <a hreflang="${code}" href="${base}manual/${code}.docx">Word</a></div>`).join("\n");
    const compare = ["before","after"].map(state=>`<figure><a href="${base}${state}.webp"><img loading="lazy" width="1448" height="540" src="${base}${state}.webp" alt="${t.alignment} · ${t[state]} · CHD 00:05 · R/C"></a><figcaption><strong>${t[state]}</strong> · CHD 00:05</figcaption></figure>`).join("\n");
    const panel = `<div class="screens">
<figure><a href="${base}effectcraft.webp"><img loading="lazy" width="2433" height="1330" src="${base}effectcraft.webp" alt="EffectCraft · ECS3D · ${t.alignment} · CHD Anaglyph · ${t.keys}"></a><figcaption>EffectCraft · CHD Anaglyph · ECS3D</figcaption></figure>
<figure><a href="${base}videos.webp"><img loading="lazy" width="664" height="980" src="${base}videos.webp" alt="ECS3D · Videos · ${t.sync}"></a><figcaption>ECS3D · Videos</figcaption></figure></div>`;
    return `<!doctype html>
<html lang="${locale}"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title}</title>
<meta name="description" content="${title}. ${t.summary}">
<meta name="robots" content="index,follow,max-image-preview:large">
<link rel="canonical" href="${url}">
${alternate}
${verification}
<meta property="og:type" content="website"><meta property="og:site_name" content="ECS3D">
<meta property="og:locale" content="${locale.replace("-","_")}"><meta property="og:url" content="${url}">
<meta property="og:title" content="${title}"><meta property="og:description" content="${t.summary}">
<meta property="og:image" content="${image}"><meta property="og:image:alt" content="${title} · µGulp ready">
<meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="${title}">
<meta name="twitter:description" content="${t.summary}"><meta name="twitter:image" content="${image}">
<meta name="twitter:image:alt" content="${title} · µGulp ready">
<link rel="icon" href="${base}s3d_logo.png"><link rel="stylesheet" href="${base}site.css">
<link rel="preload" as="image" href="${base}after.webp">
<script type="application/ld+json">${JSON.stringify(schema).replaceAll("<","\\u003c")}</script>
</head><body>
<header><a class="brand" href="${base}"><img width="37" height="42" src="${base}s3d_logo.png" alt="">ECS3D</a>
<nav><a href="#demo">Demo</a><a href="#manuals">${t.manuals}</a><a href="#faq">FAQ</a><a href="${REPO}">GitHub</a>
<details><summary>${t.language}</summary><div class="languages">${languages}</div></details></nav></header>
<main>
<section class="hero"><div><small>${VERSION}</small><h1>ECS3D · ${t.title}</h1><p>${t.summary}</p>
<div class="actions"><a id="primary-download" href="${primary}">${t.download} · ${direct ? "ZIP" : "GitHub Releases"}</a><a href="#install">${t.install}</a><a href="${base}manual/${locale}.pdf">PDF</a></div></div></section>
<section id="quick-start"><h2>${t.quickStart}</h2>
<p>${escape(t.quickPair).replace(/\*\*(.+?)\*\*/g,"<strong>$1</strong>")}</p>
<p>${t.quickReview}</p><p>${t.monitorGuide}</p>
<details><summary>${t.manualWorkflow}</summary>
<p>${t.quickOptions}</p><p>${t.quickTracking}</p><p>${t.quickManual}</p></details>
<h3>${t.batchTitle}</h3><p>${t.quickBatch}</p></section>
<section id="highlights"><h2>${t.highlights}</h2>
<ul class="highlights">${highlights(features)}</ul></section>
<section id="evolution"><h2>${t.evolutionTitle}</h2>
<p>${t.evolutionPoints}</p><p>${t.evolutionScore}</p><p>${t.evolutionSelection}</p>
<h3>${t.goalTitle}</h3><p>${t.goalExample}</p><p>${t.shotWorkflow}</p>
<p>${t.calibration}</p><p>${t.depthLab}</p></section>
<section id="demo"><h2>${t.alignment}</h2><div class="steps"><p>${t.sync}</p><p>${t.geometry}</p><p>${t.keys}</p></div>
${panel}
<div class="pair">${compare}</div>
<p>${t.measurement} · <strong>1.826 → 1.719 px</strong> · <a href="${REPO}/blob/main/tools/check_alignment.py">Python</a></p>
<a href="${REPO}/tree/main/examples/CHD">Bunker of the Dead · CHD · EffectCraft 0.24.1</a></section>
<section id="install"><h2>${t.install}</h2>
${direct ? '<div class="books downloads">'+cards.join("")+'</div>' : ""}
<p>${releaseLink} · <a href="https://github.com/storytold/effectcraft">EffectCraft</a></p>
${direct && setup ? "<p>Effect → Scan for Effect Helpers → Window → ECS3D</p>" : ""}
<p>${t.availability}</p><p>${t.restart}</p>
<details><summary>${t.source}</summary><a href="${REPO}/archive/refs/heads/main.zip">${t.source} (.zip)</a>
<p>${t.instructions}</p><pre><code>npm install
npx gulp setup</code></pre></details></section>
<section id="manuals"><h2>${t.manuals}</h2><div class="books">${manuals}</div></section>
<section id="faq"><h2>FAQ</h2>${["stereo","formats","history"].map(key=>`<h3>${t[key+"Q"]}</h3><p>${t[key+"A"]}</p>`).join("\n")}</section>
</main><footer><span>ECS3D · Meinolf Amekudzi · <a href="${REPO}">GitHub</a></span><a href="https://microgulp.dev/"><img src="${base}microgulp-ready.png" alt="µGulp ready"></a></footer>
<script>
const preferred = (${preferredPackage.toString()})(navigator);
const downloads = document.querySelector(".downloads");
if (downloads) {
    const match = downloads.querySelector('[data-package="'+preferred+'"]') || downloads.firstElementChild;
    downloads.prepend(match);
    const primary = document.getElementById("primary-download");
    primary.href = match.getAttribute("href");
    primary.textContent = match.querySelector("span").textContent;
}
if (location.protocol === "file:") {
    for (const link of document.querySelectorAll('header a[href$="/"]')) link.href += "index.html";
}
</script></body></html>\n`;
}

export function CheckSite() {
    const titles = new Set();
    const descriptions = new Set();
    const external = new Set();
    const sitemap = fs.readFileSync(path.join(DIST,"sitemap.xml"),"utf8");
    assert(fs.readFileSync(path.join(DIST,"robots.txt"),"utf8").includes(SITE+"sitemap.xml"));
    for (const locale of LOCALES) {
        const url = SITE + route(locale);
        const html = fs.readFileSync(path.join(DIST,route(locale),"index.html"),"utf8");
        assert(html.includes('lang="'+locale+'"') && html.includes('rel="canonical" href="'+url+'"'));
        assert(sitemap.includes("<loc>"+url+"</loc>"));
        for (const code of [...LOCALES,"x-default"]) {
            assert(html.includes('hreflang="'+code+'" href="'+SITE+(code==="x-default"?"":route(code))+'"'));
        }
        titles.add(html.match(/<title>(.+?)<\/title>/)[1]);
        descriptions.add(html.match(/name="description" content="([^"]+)"/)[1]);
        assert(html.includes('property="og:url" content="'+url+'"') && html.includes("twitter:card"));
        for (const tag of ["og:title","og:description","og:image","twitter:title","twitter:description","twitter:image"]) {
            assert(html.includes('"'+tag+'" content="'),tag);
        }
        assert.equal((html.match(/<h1>/g)||[]).length,1);
        assert.equal((html.match(/rel="alternate"/g)||[]).length,9);
        for (const code of LOCALES) {
            for (const ext of ["pdf","docx"]) assert(html.includes("manual/"+code+"."+ext+'"'));
        }
        const schema = JSON.parse(html.match(/application\/ld\+json">(.+?)<\/script>/)[1]);
        assert(schema["@graph"].some(item=>item["@type"]==="SoftwareApplication" && item.softwareVersion===VERSION));
        assert(!/undefined|\+\+\+VERSION|<img(?![^>]* alt=)/.test(html));
        for (const [,link] of html.matchAll(/(?:href|src)="([^"]+)"/g)) {
            const target = new URL(link,url);
            if (target.hash) assert(html.includes('id="'+target.hash.slice(1)+'"'));
            if (!target.href.startsWith(SITE)) {
                assert.equal(target.protocol,"https:");
                external.add(target.href);
                continue;
            }
            const file = target.pathname.slice(new URL(SITE).pathname.length);
            if (file.endsWith("/")) assert(LOCALES.some(code=>route(code)===file),link);
            assert(fs.statSync(path.join(DIST,file,file.endsWith("/")||!file?"index.html":"")).size>0,link);
        }
    }
    assert.equal((sitemap.match(/<loc>/g)||[]).length,LOCALES.length);
    assert.equal(titles.size,8);
    assert.equal(descriptions.size,8);
    console.log("8 locales verified. External URLs:", [...external]);
    return external;
}

function previewPackages() {
    const tag = "v"+VERSION;
    const folder = path.join(ROOT,"dist","library",tag,"assets");
    const zip = "ECS3D-"+tag+".zip";
    const exe = "ECS3D-"+tag+"-Windows-x64-Setup.exe";
    if (![zip,exe].every(name=>fs.existsSync(path.join(folder,name)))) {
        console.log("Local packages missing. Showing published downloads. Run libraryPrepare for "+tag);
        return null;
    }
    for (const name of [zip,exe]) _Write("preview/"+name,fs.readFileSync(path.join(folder,name)));
    const files = {zip:"preview/"+zip,exe:"preview/"+exe,windows:"preview/"+exe};
    for (const [key,[suffix]] of Object.entries(installers)) {
        const name = "ECS3D-"+tag+suffix;
        if (files[key] || !fs.existsSync(path.join(folder,name))) continue;
        files[key]="preview/"+name;
        _Write(files[key],fs.readFileSync(path.join(folder,name)));
    }
    return files;
}

export function Build({preview=false,available=["windows"]}={}) {
    const translations = {};
    const markdown = fs.readFileSync(path.join(ROOT,"README.md"),"utf8").replaceAll("\r\n","\n");
    assert(markdown.includes(releaseHighlights("en-US","## Release highlights ·")),"Refresh the README with websiteTranslations");
    for (const locale of LOCALES) {
        translations[locale] = _Catalog(locale,false);
        assert(markdown.includes(readmeHighlights(locale,translations[locale])),locale+" README needs websiteTranslations");
        for (const value of Object.values(translations[locale])) assert(value.trim(),locale+" missing translation");
        for (const ext of ["docx","pdf"]) {
            const file = "manual/"+locale+"."+ext;
            _Write(file,fs.readFileSync(path.join(ROOT,"docs",file)));
        }
    }
    for (const file of ["s3d_logo.png","microgulp-ready.png","social-preview.jpg"]) {
        _Write(file,fs.readFileSync(path.join(ROOT,"docs",file)));
    }
    for (const file of ["site.css","effectcraft.webp","videos.webp","before.webp","after.webp"]) {
        _Write(file,fs.readFileSync(path.join(import.meta.dirname,file)));
    }
    const localPackages = preview ? previewPackages() : null;
    for (const locale of LOCALES) _Write(route(locale)+"index.html",_Page(locale,translations,localPackages,available));
    Sitemap();
    return CheckSite();
}

if (process.argv[1] && path.resolve(process.argv[1])===fileURLToPath(import.meta.url)) Build();
