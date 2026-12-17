// Deterministic sky textures. One instance per worker, no allocations or host
// callbacks in the pixel loops. Both renders reuse the same RGBA output buffer.
const MAX: usize = 1080;
static mut OUTPUT: [u8; 4 * MAX * MAX] = [0; 4 * MAX * MAX];

fn random(seed: &mut u32) -> f64 {
    *seed = seed.wrapping_mul(1664525).wrapping_add(1013904223);
    *seed as f64 / 4294967296.0
}

fn byte(x: f64) -> u8 {
    x.round_ties_even() as u8
}

// side=0 renders the 480px nebula. A positive side selects the planet.
// Return a pointer valid until the next render call, or zero on invalid input.
#[no_mangle]
pub extern "C" fn render(height: usize, side: usize) -> *const u8 {
    if side > MAX || (side == 0 && !(1..=860).contains(&height)) {
        return std::ptr::null();
    }
    let mut seed = 115;
    let mut noise = [0f32; 65536];
    for cell in &mut noise {
        *cell = random(&mut seed) as f32;
    }
    let n = |x: f64, y: f64| {
        let (i, j) = (x.floor(), y.floor());
        let (u, v) = (x - i, y - j);
        let sample = |a: i32, b: i32| noise[((a & 255) + 256 * (b & 255)) as usize] as f64;
        let (a, b) = (i as i32, j as i32);
        (sample(a, b) * (1. - u) + sample(a + 1, b) * u) * (1. - v)
            + (sample(a, b + 1) * (1. - u) + sample(a + 1, b + 1) * u) * v
    };
    // SAFETY: the wasm instance is single threaded and cannot reenter render.
    // The host copies the output before requesting another texture.
    let out = unsafe { &mut *std::ptr::addr_of_mut!(OUTPUT) };
    if side == 0 {
        for (k, p) in out.chunks_exact_mut(4).take(height * 480).enumerate() {
            let (x, y) = ((k % 480) as f64, (k / 480) as f64);
            let t = y / height as f64 + x / 560. - 1.08;
            let f = n(x * 0.012, y * 0.014) * 0.47
                + n(x * 0.026, y * 0.026) * 0.30
                + n(x * 0.082, y * 0.082) * 0.13
                + n(x * 0.33, y * 0.33) * 0.1;
            let opacity = (f - 0.32).max(0.) * 158. * (-16. * t * t).exp();
            p.copy_from_slice(&[122, 88, 204, byte(opacity)]);
        }
    } else {
        seed = 515;
        let Some(disk) = out.get_mut(..side * side * 4) else {
            return std::ptr::null();
        };
        disk.fill(0);
        for i in 0..side {
            let a = 2. * i as f64 / side as f64 - 1.;
            for j in 0..side {
                let b = 2. * j as f64 / side as f64 - 1.;
                let s = 1. - a * a - b * b;
                if s <= 0. {
                    continue;
                }
                let z = s.sqrt();
                let k = (a * 0.4 + b * 0.91 + z * 0.22) * 20.;
                let f = n(a * 9., k * 2.) + n(a * 3., k) * 2. + n(a * 20., k * 6.) * 0.43;
                let band = n(a * 3., k + f * 0.88)
                    + n(a * 8., k * 4. + f * 2.) * 0.4
                    + random(&mut seed) * 0.11;
                let lit = (-a * 0.69 - b * 0.66 + z * 0.2).max(0.);
                let rim = (1. - z).powi(3);
                let v = lit * (0.7 + band * 0.29) + rim * (0.25 + lit * 0.6);
                let start = (j * side + i) * 4;
                let Some(pixel) = out.get_mut(start..start + 4) else {
                    return std::ptr::null();
                };
                pixel.copy_from_slice(&[
                    byte(26. + 152. * v + rim * 37.),
                    byte(21. + 133. * v + rim * 48.),
                    byte(65. + 181. * v + rim * 48.),
                    255,
                ]);
            }
        }
    }
    out.as_ptr()
}
