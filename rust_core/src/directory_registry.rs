/// Official self-hosted origin for the M.2.H VPN & DNS static site, signed
/// directory and release metadata. All built-in mirrors stay on this origin.
pub const OFFICIAL_ORIGIN: &str = "https://m2hvpn.m2hwebsolution.in";

/// Built-in signed directory endpoints. The first entry is the primary
/// manifest; the gzip and `/data/` aliases on the same origin are served by
/// Vercel from the same signed bytes.
pub fn directory_mirrors() -> [String; 4] {
    [
        format!("{OFFICIAL_ORIGIN}/manifest.json"),
        format!("{OFFICIAL_ORIGIN}/manifest.json.gz"),
        format!("{OFFICIAL_ORIGIN}/data/manifest.json"),
        format!("{OFFICIAL_ORIGIN}/data/manifest.json.gz"),
    ]
}

pub fn default_manifest_url() -> String {
    format!("{OFFICIAL_ORIGIN}/manifest.json")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn directory_mirrors_use_the_self_hosted_origin() {
        let mirrors = directory_mirrors();
        assert_eq!(mirrors.len(), 4);
        assert_eq!(mirrors[0], "https://m2hvpn.m2hwebsolution.in/manifest.json");
        assert_eq!(
            mirrors[1],
            "https://m2hvpn.m2hwebsolution.in/manifest.json.gz"
        );
        assert_eq!(
            mirrors[2],
            "https://m2hvpn.m2hwebsolution.in/data/manifest.json"
        );
        assert_eq!(
            mirrors[3],
            "https://m2hvpn.m2hwebsolution.in/data/manifest.json.gz"
        );
        assert!(mirrors
            .iter()
            .all(|url| url.starts_with("https://m2hvpn.m2hwebsolution.in/")));
        assert_eq!(default_manifest_url(), mirrors[0]);
    }
}
