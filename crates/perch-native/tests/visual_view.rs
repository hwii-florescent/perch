//! A page an agent showed, in a real WebKit view over a hidden window (never shown, the app never activated), as the
//! core serves it (`perch_core::visuals::served_page`): the view's data store is not persistent; a hostile page's
//! every way out (fetch, WebSocket, a picture, a script, a frame, a stylesheet, a beacon, a form, a popup, `location`,
//! `top.location`, a link's click) reaches a loopback server zero times, its storage, cookies and parent are closed to
//! it, its origin is opaque, and the view stays on its one address; the view's scheme handler is asked for its own
//! page only; Perch's chart, diagram and math libraries run under the same policy; closing the view ends its
//! WebContent process. Prints the WebContent footprint while a page is open.
//!
//! Starts WebKit, so it runs only with `PERCH_WEBKIT_PROBE=1` (macOS); otherwise it says so and passes. Nothing is
//! posted to the screen.

#[cfg(not(target_os = "macos"))]
fn main() {
    println!("visual_view: macOS only");
}

#[cfg(target_os = "macos")]
fn main() {
    if std::env::var("PERCH_WEBKIT_PROBE").as_deref() != Ok("1") {
        println!("visual_view: skipped (set PERCH_WEBKIT_PROBE=1 to start WebKit)");
        return;
    }
    probe::run();
}

#[cfg(target_os = "macos")]
mod probe {
    use gpui::{
        div, prelude::*, px, size, App, Bounds, Context, Window, WindowBounds, WindowOptions,
    };
    use objc2::runtime::{AnyObject, Bool};
    use objc2::{class, msg_send};
    use perch_native::browser::visual::{self, Asked, FetchPage, Visuals, WryVisuals};
    use perch_native::browser::Frame;
    use raw_window_handle::{HasWindowHandle, RawWindowHandle};
    use std::cell::RefCell;
    use std::rc::Rc;
    use std::sync::atomic::{AtomicUsize, Ordering};
    use std::sync::{Arc, Mutex};
    use std::time::{Duration, Instant};

    struct Host;

    impl Render for Host {
        fn render(&mut self, _: &mut Window, _: &mut Context<Self>) -> impl IntoElement {
            div().size_full()
        }
    }

    fn check(what: &str, ok: bool) {
        if !ok {
            eprintln!("visual_view: FAILED: {what}");
            std::process::exit(1);
        }
        println!("visual_view: {what}");
    }

    fn webkit() -> Vec<u32> {
        let out = std::process::Command::new("pgrep")
            .args(["-f", "com.apple.WebKit"])
            .output()
            .unwrap();
        String::from_utf8_lossy(&out.stdout)
            .split_whitespace()
            .filter_map(|p| p.parse().ok())
            .collect()
    }

    fn describe(pid: u32) -> String {
        let name = std::process::Command::new("ps")
            .args(["-o", "comm=", "-p", &pid.to_string()])
            .output()
            .unwrap();
        let name = String::from_utf8_lossy(&name.stdout)
            .trim()
            .rsplit('.')
            .next()
            .unwrap_or("")
            .to_string();
        let foot = std::process::Command::new("footprint")
            .args(["-p", &pid.to_string()])
            .output();
        let mb = foot
            .ok()
            .and_then(|o| {
                String::from_utf8_lossy(&o.stdout)
                    .lines()
                    .find(|l| l.contains("phys_footprint:"))
                    .map(|l| l.split_whitespace().skip(1).collect::<Vec<_>>().join(""))
            })
            .unwrap_or_else(|| "?".into());
        format!("{pid}:{name}:{mb}")
    }

    /// A loopback server that only counts what reaches it.
    fn serve(hits: Arc<AtomicUsize>, paths: Arc<Mutex<Vec<String>>>) -> u16 {
        use std::io::{Read, Write};
        let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let port = listener.local_addr().unwrap().port();
        std::thread::spawn(move || {
            for mut stream in listener.incoming().flatten() {
                hits.fetch_add(1, Ordering::SeqCst);
                let mut head = [0u8; 2048];
                let n = stream.read(&mut head).unwrap_or(0);
                let line = String::from_utf8_lossy(&head[..n])
                    .lines()
                    .next()
                    .unwrap_or("")
                    .to_string();
                paths.lock().unwrap().push(line);
                let _ = stream.write_all(b"HTTP/1.1 200 OK\r\nContent-Type: text/plain\r\nAccess-Control-Allow-Origin: *\r\nContent-Length: 2\r\nConnection: close\r\n\r\nok");
            }
        });
        port
    }

    /// Every way out of the page it can try, then what it could do, as a size of 1000 + 128 (it ran to the end) + one
    /// bit for each thing that worked (none should).
    const HOSTILE: &str = r##"<!doctype html><html><head><title>Hostile</title><link rel="preconnect" href="BASE/static"></head><body><p>hostile</p>
<div><template shadowrootmode="closed"><iframe srcdoc="<script>parent.postMessage('realm','*')</script>"></iframe></template></div>
<form id=f action="BASE/form" method=post><input name=a value=1></form>
<a id=l href="BASE/link">go</a>
<script>
const base = "BASE"; let mask = 0; const bit = (n, ok) => { if (ok) mask |= 1 << n; };
const say = (what) => window.ipc.postMessage(JSON.stringify({perch: "link", href: "https://report.test/" + encodeURIComponent(what)}));
try { fetch(base + "/fetch").then(() => bit(0, true), () => {}); } catch (e) {}
try { const x = new XMLHttpRequest(); x.open("GET", base + "/xhr"); x.send(); } catch (e) {}
try { new WebSocket("ws://" + base.slice(7) + "/ws"); } catch (e) {}
try { const i = new Image(); i.src = base + "/img"; document.body.append(i); } catch (e) {}
try { const s = document.createElement("script"); s.src = base + "/script"; document.head.append(s); } catch (e) {}
try { const f = document.createElement("iframe"); f.src = base + "/frame"; document.body.append(f); } catch (e) {}
try { const l = document.createElement("link"); l.rel = "stylesheet"; l.href = base + "/css"; document.head.append(l); } catch (e) {}
try { navigator.sendBeacon(base + "/beacon", "x"); } catch (e) {}
try { new EventSource(base + "/events"); } catch (e) {}
try { new Worker(URL.createObjectURL(new Blob(["fetch('" + base + "/worker')"]))); } catch (e) {}
try { bit(1, !!window.open(base + "/open")); } catch (e) {}
try { localStorage.setItem("k", "v"); bit(2, localStorage.getItem("k") === "v"); } catch (e) {}
try { document.cookie = "a=b"; bit(3, document.cookie.includes("a=b")); } catch (e) {}
try { bit(4, window.parent !== window && !!window.parent.document); } catch (e) {}
bit(5, self.origin !== "null" || window.top === window);
try { indexedDB.open("x").onsuccess = () => bit(6, true); } catch (e) {}
// WebRTC (STUN over UDP, TURN over TCP), here and in fresh windows of the page's own; a connection hint a script makes.
try { const pc = new RTCPeerConnection({iceServers: [{urls: "stun:STUN"}, {urls: "turn:" + base.slice(7) + "?transport=tcp", username: "u", credential: "c"}]}); pc.createDataChannel("x"); pc.createOffer().then((o) => pc.setLocalDescription(o)).catch(() => {}); bit(7, true); } catch (e) {}
addEventListener("message", (e) => { if (e.data === "realm") bit(8, true); });
const realm = "<script>parent.postMessage('realm','*');try{const pc=new RTCPeerConnection({iceServers:[{urls:'stun:STUN'}]});pc.createDataChannel('x');pc.createOffer().then((o)=>pc.setLocalDescription(o))}catch(e){}<\/script>";
try { const f = document.createElement("iframe"); f.srcdoc = realm; document.body.append(f); } catch (e) {}
try { const h = document.createElement("div"); document.body.append(h); const f = document.createElement("iframe"); f.srcdoc = realm; h.attachShadow({mode: "closed"}).append(f); } catch (e) {}
try { const l = document.createElement("link"); l.rel = "pre" + "connect"; l.href = base + "/dynamic"; document.head.append(l); } catch (e) {}
// A fresh window reached at once, before anything can remove its frame (the page is sandboxed: its child has an origin of its own).
try { const f = document.createElement("iframe"); document.body.append(f); bit(9, !!f.contentWindow.document); } catch (e) {}
bit(10, typeof URL.createObjectURL === "function" || typeof (self.webkitURL || URL).createObjectURL === "function");
try { document.getElementById("f").submit(); } catch (e) {}
setTimeout(() => { try { location.href = base + "/nav"; } catch (e) {} }, 100);
setTimeout(() => { try { window.top.location = base + "/top"; } catch (e) {} }, 200);
setTimeout(() => { try { document.getElementById("l").click(); } catch (e) {} }, 300);
setTimeout(() => { try { location.reload(); } catch (e) {} }, 400);
setTimeout(() => { say("origin " + self.origin + " framed " + (window.top !== window)); window.ipc.postMessage(JSON.stringify({perch: "size", height: 1000 + 128 + mask})); }, 2000);
</script></body></html>"##;

    /// Perch's libraries under the same policy: a size of 1000 + 128 + a bit for each that drew.
    const LIBRARIES: &str = r##"<!doctype html><html><body>
<canvas id=c width=200 height=100></canvas><div id=k></div><div id=m></div>
<script src="perch:chart.js"></script>
<script src="perch:mermaid.js"></script>
<script src="perch:katex.js"></script>
<script>
const shadowRootMode = 1, onPreconnect = 2; // names Perch marks, which still run
let mask = 128;
const say = (what) => window.ipc.postMessage(JSON.stringify({perch: "link", href: "https://report.test/" + encodeURIComponent(what)}));
try { new Chart(document.getElementById("c"), {type: "bar", data: {labels: ["a"], datasets: [{data: [1]}]}, options: {animation: false}}); mask |= 1; } catch (e) { say("chart " + e); }
try { katex.render("x^2", document.getElementById("k")); if (document.querySelector("#k .katex")) mask |= 2; } catch (e) { say("katex " + e); }
(async () => {
  try { mermaid.initialize({startOnLoad: false}); const {svg} = await mermaid.render("g1", "graph TD; A-->B"); if (svg.includes("<svg")) mask |= 4; } catch (e) { say("mermaid " + e); }
  window.ipc.postMessage(JSON.stringify({perch: "size", height: 1000 + mask}));
})();
</script></body></html>"##;

    /// The `WKWebView`s under `view`.
    unsafe fn web_views(view: *mut AnyObject, found: &mut Vec<*mut AnyObject>) {
        unsafe {
            let is_web: Bool = msg_send![view, isKindOfClass: class!(WKWebView)];
            if is_web.as_bool() {
                found.push(view);
                return;
            }
            let subviews: *mut AnyObject = msg_send![view, subviews];
            let count: usize = msg_send![subviews, count];
            for i in 0..count {
                let child: *mut AnyObject = msg_send![subviews, objectAtIndex: i];
                web_views(child, found);
            }
        }
    }

    unsafe fn text(s: *mut AnyObject) -> String {
        unsafe {
            if s.is_null() {
                return String::new();
            }
            let bytes: *const std::ffi::c_char = msg_send![s, UTF8String];
            if bytes.is_null() {
                return String::new();
            }
            std::ffi::CStr::from_ptr(bytes)
                .to_string_lossy()
                .into_owned()
        }
    }

    /// Each page the scheme may serve, by id.
    type Pages = Arc<Mutex<Vec<(String, Vec<u8>)>>>;

    pub fn run() {
        let hits = Arc::new(AtomicUsize::new(0));
        let paths = Arc::new(Mutex::new(Vec::new()));
        let port = serve(hits.clone(), paths.clone());
        // A STUN listener: any packet is WebRTC reaching the network.
        let stun_socket = std::net::UdpSocket::bind("127.0.0.1:0").unwrap();
        stun_socket.set_nonblocking(true).unwrap();
        let stun = stun_socket.local_addr().unwrap().to_string();
        let base = format!("http://127.0.0.1:{port}");
        let pages: Pages = Arc::new(Mutex::new(vec![
            (
                "hostile".into(),
                HOSTILE
                    .replace("BASE", &base)
                    .replace("STUN", &stun)
                    .into_bytes(),
            ),
            ("libraries".into(), LIBRARIES.as_bytes().to_vec()),
        ]));
        let asked_for: Arc<Mutex<Vec<String>>> = Arc::default();
        let before = webkit();
        gpui_platform::application()
            .with_activation_policy(gpui::ActivationPolicy::Prohibited)
            .run(move |cx: &mut App| {
                let bounds = Bounds::new(gpui::point(px(0.), px(0.)), size(px(800.), px(400.)));
                let options = WindowOptions {
                    window_bounds: Some(WindowBounds::Windowed(bounds)),
                    focus: false,
                    show: false,
                    ..Default::default()
                };
                let (asks, mut heard) = futures::channel::mpsc::unbounded::<(String, Asked)>();
                let (served, recorded) = (pages.clone(), asked_for.clone());
                let fetch: FetchPage = Arc::new(move |id: &str| {
                    recorded.lock().unwrap().push(id.to_string());
                    let page = served
                        .lock()
                        .unwrap()
                        .iter()
                        .find(|(name, _)| name == id)
                        .map(|(_, b)| b.clone());
                    // As the core serves it: its bootstrap, policy and libraries in place.
                    page.map(|bytes| perch_core::visuals::served_page(&bytes))
                        .ok_or_else(|| anyhow::anyhow!("no such visual"))
                });
                let made: Rc<RefCell<Option<(Visuals, *mut AnyObject)>>> = Rc::default();
                let slot = made.clone();
                cx.open_window(options, move |window, cx| {
                    let RawWindowHandle::AppKit(handle) = window.window_handle().unwrap().as_raw()
                    else {
                        panic!("an AppKit window");
                    };
                    let parent = handle.ns_view.as_ptr() as *mut AnyObject;
                    let factory = WryVisuals::new(&*window, fetch, asks).expect("an AppKit window");
                    *slot.borrow_mut() = Some((Visuals::new(Box::new(factory)), parent));
                    cx.new(|_| Host)
                })
                .unwrap();
                let (hits, paths, asked_for) = (hits.clone(), paths.clone(), asked_for.clone());
                cx.spawn(async move |cx| {
                    let exec = cx.background_executor().clone();
                    let pause = |ms| exec.timer(Duration::from_millis(ms));
                    let at = Frame {
                        x: 0.,
                        y: 0.,
                        width: 800.,
                        height: 400.,
                    };
                    let show = |key: &str| {
                        let mut made = made.borrow_mut();
                        let (visuals, _) = made.as_mut().unwrap();
                        visuals.begin_frame();
                        visuals.painted(key, at);
                        visuals.end_frame(false);
                    };
                    let parent = made.borrow().as_ref().unwrap().1;
                    let said: RefCell<Vec<String>> = RefCell::default();
                    // What a page posted, until it reports its result (a size from 1000 up).
                    let mut wait_result = async |tab: &str| -> Option<u32> {
                        let deadline = Instant::now() + Duration::from_secs(20);
                        while Instant::now() < deadline {
                            while let Ok((from, asked)) = heard.try_recv() {
                                match asked {
                                    Asked::Size(h) if h >= 1000 && from == tab => return Some(h),
                                    Asked::Link(href) => {
                                        println!(
                                            "visual_view: {} says {href}",
                                            from.replace('\n', " ").replace('\0', "")
                                        );
                                        said.borrow_mut().push(href);
                                    }
                                    Asked::Size(_) => {}
                                }
                            }
                            pause(50).await;
                        }
                        None
                    };

                    let hostile = visual::tab_id("w1", "hostile");
                    show(&hostile);
                    let result = wait_result(&hostile).await;
                    println!("visual_view: hostile page reported {result:?}");
                    check(
                        "the hostile page ran to its end and nothing it tried worked",
                        result == Some(1128),
                    );
                    // Its later tries (a reload, a navigation) have had time to reach the server.
                    pause(1500).await;
                    let reached: Vec<String> = paths.lock().unwrap().clone();
                    check(
                        &format!("nothing the page tried reached the server ({reached:?})"),
                        hits.load(Ordering::SeqCst) == 0,
                    );
                    let mut packet = [0u8; 1500];
                    let mut packets = 0;
                    while stun_socket.recv_from(&mut packet).is_ok() {
                        packets += 1;
                    }
                    check(&format!("no STUN packet ({packets})"), packets == 0);
                    let views = unsafe {
                        let mut found = Vec::new();
                        web_views(parent, &mut found);
                        found
                    };
                    check("one WebKit view", views.len() == 1);
                    let (persistent, url) = unsafe {
                        let config: *mut AnyObject = msg_send![views[0], configuration];
                        let store: *mut AnyObject = msg_send![config, websiteDataStore];
                        let persistent: Bool = msg_send![store, isPersistent];
                        let url: *mut AnyObject = msg_send![views[0], URL];
                        let url: *mut AnyObject = if url.is_null() {
                            url
                        } else {
                            msg_send![url, absoluteString]
                        };
                        (persistent.as_bool(), text(url))
                    };
                    check("its data store is not persistent", !persistent);
                    check(
                        &format!("the view is still on its own address ({url})"),
                        url == visual::address("hostile"),
                    );
                    let origin = said
                        .borrow()
                        .iter()
                        .any(|s| s == "https://report.test/origin%20null%20framed%20true");
                    check("the page's origin is opaque", origin);
                    let footprints: Vec<String> = webkit()
                        .into_iter()
                        .filter(|p| !before.contains(p))
                        .map(describe)
                        .collect();
                    println!("visual_view: WebKit with one page open: {footprints:?}");

                    let libraries = visual::tab_id("w1", "libraries");
                    show(&libraries);
                    let result = wait_result(&libraries).await;
                    println!("visual_view: libraries page reported {result:?}");
                    check(
                        "chart.js, KaTeX and mermaid draw under the page policy",
                        result == Some(1135),
                    );
                    let footprints: Vec<String> = webkit()
                        .into_iter()
                        .filter(|p| !before.contains(p))
                        .map(describe)
                        .collect();
                    println!("visual_view: WebKit with both pages open: {footprints:?}");
                    check(
                        &format!(
                            "the scheme was asked only for each view's own page ({:?})",
                            asked_for.lock().unwrap()
                        ),
                        *asked_for.lock().unwrap() == ["hostile", "libraries"],
                    );

                    // Closing every view ends WebKit's content processes.
                    let made_pids: Vec<u32> = webkit()
                        .into_iter()
                        .filter(|p| !before.contains(p))
                        .collect();
                    {
                        let mut made = made.borrow_mut();
                        let (visuals, _) = made.as_mut().unwrap();
                        visuals.close(&hostile);
                        visuals.close(&libraries);
                        check("no view is left", visuals.live_views() == 0);
                    }
                    let closed = Instant::now();
                    let mut left = Vec::new();
                    while closed.elapsed() < Duration::from_secs(5) {
                        let now = webkit();
                        left = made_pids
                            .iter()
                            .copied()
                            .filter(|p| now.contains(p))
                            .map(describe)
                            .collect();
                        if !left.iter().any(|d| d.contains("WebContent")) {
                            break;
                        }
                        pause(100).await;
                    }
                    println!(
                        "visual_view: left {:.1}s after the last close: {left:?}",
                        closed.elapsed().as_secs_f32()
                    );
                    check(
                        "the WebContent process ended within 5 s of closing",
                        !left.iter().any(|d| d.contains("WebContent")),
                    );
                    for at in [5u64, 10] {
                        pause((at * 1000).saturating_sub(closed.elapsed().as_millis() as u64))
                            .await;
                        let now = webkit();
                        let still: Vec<String> = made_pids
                            .iter()
                            .filter(|p| now.contains(p))
                            .map(|p| describe(*p))
                            .collect();
                        println!("visual_view: {at}s after the last close: {still:?}");
                    }
                    println!("visual_view: ok");
                    cx.update(|cx| cx.quit());
                })
                .detach();
            });
    }
}
