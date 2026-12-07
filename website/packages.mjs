export const installers = {
    windows: ["-Windows-x64-Setup.exe", "Windows x64", "EXE"],
    mac: ["-macOS-Universal.pkg", "macOS Universal", "PKG"],
    linux: ["-Linux-x64.tar.gz", "Linux x64", "tar.gz"],
    deb: ["-Linux-x64.deb", "Debian / Ubuntu x64", "DEB"]
};

export function preferredPackage(browser) {
    const platform = browser.userAgentData?.platform || browser.platform || "";
    if (/Android|iPhone|iPad|iPod|CrOS/i.test(browser.userAgent) ||
        (/Mac/i.test(platform) && browser.maxTouchPoints > 1)) return "zip";
    if (/Mac/i.test(platform)) return "mac";
    if (/arm|aarch64|i686/i.test(platform + " " + browser.userAgent)) return "zip";
    if (/^Win/i.test(platform)) return "windows";
    if (/Linux/i.test(platform)) return "linux";
    return "zip";
}
