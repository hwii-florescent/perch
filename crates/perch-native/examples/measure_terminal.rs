//! Terminal timings that need the native client's own code (the core, daemon and WebSocket sides are
//! measured by scripts/measure-perf.mjs). Release build, no window: GPUI's headless Metal renderer.
//!
//!   measure_terminal vt <file> [cols rows chunk-bytes]   parser time: the same bytes through the daemon's
//!                                                        screen, the client's terminal, and the client's
//!                                                        terminal with a frame read per chunk
//!   measure_terminal echo [count] [flood]                a key into the client's terminal view, to the frame
//!                                                        that shows it, against the core PERCHD_DIR names
//!                                                        (a private one: see docs/TESTING.md); with "flood" another
//!                                                        terminal on the same core prints ASCII as fast as it can
//!
//! Nothing here takes focus or opens a window.

use gpui::{
    px, size, AppContext, HeadlessAppContext, KeyDownEvent, Keystroke, Modifiers, Window,
    WindowHandle,
};
use perch_native::client::Core;
use perch_native::terminal::vt::Vt;
use perch_native::terminal::{Status, TerminalView};
use perch_native::ui::OpenSession;
use std::sync::Arc;
use std::time::{Duration, Instant};

fn main() {
    let args: Vec<String> = std::env::args().collect();
    match args.get(1).map(String::as_str) {
        Some("vt") if args.len() >= 3 => vt(&args),
        Some("echo") => echo(&args),
        _ => {
            eprintln!(
                "usage: measure_terminal vt <file> [cols rows chunk-bytes] | echo [count] [flood]"
            );
            std::process::exit(2);
        }
    }
}

fn stats(label: &str, mut v: Vec<f64>) {
    v.sort_by(|a, b| a.partial_cmp(b).unwrap());
    let q = |p: f64| v[(((p / 100.0) * v.len() as f64).ceil() as usize).clamp(1, v.len()) - 1];
    println!(
        "{label}: n={} min={:.3} p50={:.3} p95={:.3} p99={:.3} max={:.3} ms",
        v.len(),
        v[0],
        q(50.0),
        q(95.0),
        q(99.0),
        v[v.len() - 1]
    );
}

fn vt(args: &[String]) {
    let data = std::fs::read(&args[2]).expect("read the file");
    let num = |i: usize, d: usize| args.get(i).map_or(d, |s| s.parse().expect("a number"));
    let (cols, rows, chunk) = (num(3, 100) as u16, num(4, 30) as u16, num(5, 32 * 1024));
    let mib = data.len() as f64 / 1048576.0;
    println!(
        "file {} bytes, {cols}x{rows}, chunks of {chunk} bytes",
        data.len()
    );
    let median = |mut v: Vec<f64>| {
        v.sort_by(|a, b| a.partial_cmp(b).unwrap());
        v[v.len() / 2]
    };
    // The daemon's emulator, which sees every byte the shell writes.
    let secs: Vec<f64> = (0..3)
        .map(|_| {
            let mut screen = perchd::screen::Screen::new(cols, rows).expect("screen");
            let t = Instant::now();
            for c in data.chunks(chunk) {
                screen.process(c);
            }
            t.elapsed().as_secs_f64()
        })
        .collect();
    println!(
        "perchd Screen::process: {:.1} MiB/s (median of 3, {:.3} s)",
        mib / median(secs.clone()),
        median(secs)
    );
    // The view's emulator, parse only.
    let secs: Vec<f64> = (0..3)
        .map(|_| {
            let mut vt = Vt::new(cols, rows);
            let t = Instant::now();
            for c in data.chunks(chunk) {
                vt.write(c);
            }
            t.elapsed().as_secs_f64()
        })
        .collect();
    println!(
        "client Vt::write: {:.1} MiB/s (median of 3, {:.3} s)",
        mib / median(secs.clone()),
        median(secs)
    );
    // Parse plus one frame read per chunk: what the view does before it hands a frame to GPUI, at the
    // most frames a stream can ask for (the window draws at most once per display refresh).
    let mut frame_ms = Vec::new();
    let secs: Vec<f64> = (0..3)
        .map(|run| {
            let mut vt = Vt::new(cols, rows);
            let t = Instant::now();
            for c in data.chunks(chunk) {
                vt.write(c);
                if vt.needs_draw() {
                    let f = Instant::now();
                    let frame = vt.frame();
                    std::hint::black_box(&frame);
                    if run == 2 {
                        frame_ms.push(f.elapsed().as_secs_f64() * 1000.0);
                    }
                }
            }
            t.elapsed().as_secs_f64()
        })
        .collect();
    println!(
        "client Vt::write + frame per chunk: {:.1} MiB/s (median of 3, {:.3} s)",
        mib / median(secs.clone()),
        median(secs)
    );
    if !frame_ms.is_empty() {
        stats("client Vt::frame after a chunk", frame_ms);
    }
}

fn key(text: &str) -> KeyDownEvent {
    let keystroke = match text {
        "ctrl-u" => Keystroke {
            modifiers: Modifiers {
                control: true,
                ..Modifiers::default()
            },
            key: "u".into(),
            key_char: None,
        },
        _ => Keystroke {
            modifiers: Modifiers::default(),
            key: text.into(),
            key_char: Some(text.into()),
        },
    };
    KeyDownEvent {
        keystroke,
        is_held: false,
        prefer_character_input: false,
    }
}

struct Harness {
    cx: HeadlessAppContext,
    window: WindowHandle<TerminalView>,
}

impl Harness {
    fn pump(&mut self) {
        self.cx.run_until_parked();
    }
    fn draw(&mut self) -> f64 {
        let t = Instant::now();
        self.cx
            .update_window(self.window.into(), |_, window: &mut Window, cx| {
                let _ = window.draw(cx);
            })
            .unwrap();
        t.elapsed().as_secs_f64() * 1000.0
    }
    fn view<R>(
        &mut self,
        f: impl FnOnce(&mut TerminalView, &mut gpui::Context<TerminalView>) -> R,
    ) -> R {
        self.window
            .update(&mut self.cx, |v, _, cx| f(v, cx))
            .unwrap()
    }
    fn rows(&mut self) -> Vec<String> {
        self.view(|v, _| {
            let frame = v.frame();
            (0..frame.rows.len()).map(|y| frame.row_text(y)).collect()
        })
    }
    fn wait(&mut self, what: &str, done: impl Fn(&mut Self) -> bool) {
        let deadline = Instant::now() + Duration::from_secs(30);
        loop {
            self.pump();
            self.draw();
            if done(self) {
                return;
            }
            assert!(Instant::now() < deadline, "timed out waiting for {what}");
            std::thread::sleep(Duration::from_millis(10));
        }
    }
}

fn echo(args: &[String]) {
    let count: usize = args.get(2).and_then(|s| s.parse().ok()).unwrap_or(200);
    let flood = args.iter().any(|a| a == "flood");
    let core = Core::discover(&perchd::server::default_dir())
        .expect("PERCHD_DIR must name a running headless core");
    let setup = tokio::runtime::Builder::new_current_thread()
        .enable_all()
        .build()
        .unwrap();
    let session_id = setup.block_on(async {
        let mut connection = core.connect().await.unwrap();
        let id = connection.create_session(None, None).await.unwrap();
        let terminal = connection.open_terminal(&id, 100, 30).await.unwrap();
        connection.release_terminal(&terminal).await.unwrap();
        id
    });
    if flood {
        // Another shell on the same core, watched by its own connection that reads everything.
        let core = core.clone();
        std::thread::spawn(move || {
            let rt = tokio::runtime::Builder::new_current_thread()
                .enable_all()
                .build()
                .unwrap();
            rt.block_on(async {
                let mut connection = core.connect().await.unwrap();
                let id = connection.create_session(None, None).await.unwrap();
                let terminal = connection.open_terminal(&id, 100, 30).await.unwrap();
                connection
                    .terminal_input(&terminal, "yes 'perch flood line 0123456789 the quick brown fox jumps over the lazy dog'\n", false)
                    .await
                    .unwrap();
                while connection.next().await.is_ok() {}
            });
        });
        std::thread::sleep(Duration::from_secs(2));
    }
    let open = OpenSession {
        host_id: "local".into(),
        session_id,
        title: "shell".into(),
        provider_id: Some("terminal".into()),
        blank: false,
        core_url: None,
    };
    let mut cx = HeadlessAppContext::with_platform(
        gpui_platform::current_platform(true).text_system(),
        Arc::new(()),
        gpui_platform::current_headless_renderer,
    );
    let window = cx
        .open_window(size(px(900.), px(420.)), |_, cx| {
            cx.new(|cx| TerminalView::attach(core, &open, cx))
        })
        .unwrap();
    let mut h = Harness { cx, window };
    h.wait("the terminal to attach", |h| {
        h.view(|v, _| v.status().clone()) == Status::Live
    });
    h.wait("the prompt", |h| h.rows().iter().any(|r| r.contains('$')));
    let (mut total, mut parsed, mut drawn) = (Vec::new(), Vec::new(), Vec::new());
    for _ in 0..count {
        h.pump();
        let t0 = Instant::now();
        assert!(h.view(|v, cx| v.key_down(&key("x"), cx)));
        let mut seen_parsed = None;
        let mut draw_ms = 0.0;
        loop {
            h.pump();
            // frame() brings the view's emulator up to date: the key's echo is in it once the bytes have been parsed.
            if h.rows().iter().any(|r| r.contains("$ x")) {
                seen_parsed = Some(t0.elapsed().as_secs_f64() * 1000.0);
                draw_ms = h.draw();
                break;
            }
            if t0.elapsed() > Duration::from_secs(5) {
                eprintln!("no echo within 5 s");
                break;
            }
            std::thread::sleep(Duration::from_micros(100));
        }
        total.push(t0.elapsed().as_secs_f64() * 1000.0);
        parsed.push(seen_parsed.unwrap_or(f64::NAN));
        drawn.push(draw_ms);
        // Clear the line (ctrl-U) and let the screen settle before the next key.
        assert!(h.view(|v, cx| v.key_down(&key("ctrl-u"), cx)));
        h.wait("the line to clear", |h| {
            !h.rows().iter().any(|r| r.contains("$ x"))
        });
        std::thread::sleep(Duration::from_millis(25 + (total.len() as u64 * 7) % 40));
    }
    println!(
        "echo{}: key_down to a frame drawn with the key in it",
        if flood {
            " (another terminal flooding)"
        } else {
            ""
        }
    );
    stats(
        "  key to the echo in the view's emulator",
        parsed.into_iter().filter(|x| x.is_finite()).collect(),
    );
    stats("  the draw call that showed it", drawn);
    stats("  key to the drawn frame (total)", total);
}
