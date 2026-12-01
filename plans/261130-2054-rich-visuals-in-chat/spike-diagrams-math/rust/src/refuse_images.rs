//! usvg's default resolver reads any local file or data URL an SVG names in `<image href>`; the
//! spike's binaries draw untrusted renderer output, so they refuse every reference instead.

pub fn refuse_images(options: &mut usvg::Options) {
    options.image_href_resolver = usvg::ImageHrefResolver {
        resolve_data: Box::new(|_, _, _| None),
        resolve_string: Box::new(|_, _| None),
    };
}
