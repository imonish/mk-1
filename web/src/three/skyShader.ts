// GLSL for the live sky ("dramatic": big cloud banks, a moon at night, and an opening
// flight out of a cloud). Colours were sampled from the two screen recordings:
//   light: white-blue haze #f4f7fc → #e0e8f4, white cloud tops over blue-grey bellies, page below #f5f6f9
//   dark:  blue sky #1e2b44 → #2a3f61, moonlit cloud edges, falling to #0a0a0b below the first screen

export const vertexShader = /* glsl */ `
  void main() {
    // drei's ScreenQuad already spans the whole screen in clip space
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

export const fragmentShader = /* glsl */ `
  precision highp float;

  uniform float uTime;
  uniform vec2  uRes;      // drawing buffer size in pixels
  uniform float uScroll;   // page scroll, in viewport heights
  uniform float uDark;     // 0 = daylight, 1 = night
  uniform float uStrength; // 1 on the landing page, lower behind app screens
  uniform vec2  uPointer;  // smoothed pointer, -1..1, for a little parallax
  uniform float uIntro;    // opening flight through the clouds: 0 = start, 1 = finished

  // 2D simplex noise: webgl-noise by Ian McEwan, Ashima Arts (MIT licence)
  vec3 permute(vec3 x) { return mod(((x * 34.0) + 1.0) * x, 289.0); }
  float snoise(vec2 v) {
    const vec4 C = vec4(0.211324865405187, 0.366025403784439, -0.577350269189626, 0.024390243902439);
    vec2 i = floor(v + dot(v, C.yy));
    vec2 x0 = v - i + dot(i, C.xx);
    vec2 i1 = (x0.x > x0.y) ? vec2(1.0, 0.0) : vec2(0.0, 1.0);
    vec4 x12 = x0.xyxy + C.xxzz;
    x12.xy -= i1;
    i = mod(i, 289.0);
    vec3 p = permute(permute(i.y + vec3(0.0, i1.y, 1.0)) + i.x + vec3(0.0, i1.x, 1.0));
    vec3 m = max(0.5 - vec3(dot(x0, x0), dot(x12.xy, x12.xy), dot(x12.zw, x12.zw)), 0.0);
    m = m * m; m = m * m;
    vec3 x = 2.0 * fract(p * C.www) - 1.0;
    vec3 h = abs(x) - 0.5;
    vec3 ox = floor(x + 0.5);
    vec3 a0 = x - ox;
    m *= 1.79284291400159 - 0.85373472095314 * (a0 * a0 + h * h);
    vec3 g;
    g.x = a0.x * x0.x + h.x * x0.y;
    g.yz = a0.yz * x12.xz + h.yz * x12.yw;
    return 130.0 * dot(m, g);
  }

  // Five octaves of noise, rotated each step so no grid shows through
  float fbm(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    mat2 m = mat2(1.6, 1.2, -1.2, 1.6);
    for (int i = 0; i < 5; i++) {
      v += a * snoise(p);
      p = m * p;
      a *= 0.5;
    }
    return 0.5 + 0.5 * v; // roughly 0..1
  }

  float hash(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  void main() {
    vec2 uv = gl_FragCoord.xy / uRes;          // 0..1, y up
    float aspect = uRes.x / uRes.y;
    float py = (1.0 - uv.y) + uScroll;         // 0 at the top of the page, 1 at the bottom of the first screen
    float t = uTime;
    vec2 base = vec2(uv.x * aspect, py);       // page position, x corrected for screen shape
    vec2 centre = vec2(0.5 * aspect, 0.45);

    // The opening flight: uIntro runs 0 → 1. eased = fast at first, settling gently.
    float eased = 1.0 - pow(1.0 - uIntro, 3.0);
    // As the camera glides forward the far clouds grow a little, then hold still.
    float approach = mix(1.3, 1.0, eased);

    // Cloud field: big soft masses with finer billows on top, drifting slowly to the right.
    // Only a gentle warp, so the shapes read as cloud rather than smoke or marble.
    vec2 p = (centre + (base - centre) * approach) * 1.05;
    p += vec2(t * 0.010, 0.0) + uPointer * vec2(0.035, 0.02);
    vec2 q = vec2(fbm(p + vec2(0.0, t * 0.006)), fbm(p + vec2(5.2, 1.3) - t * 0.004));
    vec2 w = p + 0.75 * q + vec2(1.7, 9.2);
    float big = fbm(p * 0.45 + vec2(3.1, 7.7) + t * 0.004);
    // mixing two noises flattens them, so stretch the contrast back out
    float f = (mix(fbm(w), big, 0.5) - 0.5) * 1.7 + 0.5;
    // One extra sample toward the light gives each cloud a lit side and a shaded side
    float f2 = (mix(fbm(w + vec2(0.06, 0.05)), big, 0.5) - 0.5) * 1.7 + 0.5;
    float shade = clamp((f - f2) * 9.0, -1.0, 1.0);

    // Clouds live at the top of the page and thin out below the first screen
    float band = 1.0 - smoothstep(0.6, 1.3, py);
    // Big banks at the sides; a thinner gap behind the headline keeps the title readable
    float sides = smoothstep(0.04, 0.40, abs(uv.x - 0.5));
    float cover = band * (0.5 + 0.5 * sides) * uStrength;
    float d = smoothstep(0.40, 0.72, f) * cover;
    float lit = 0.5 + 0.5 * shade;             // 1 on the side facing the light, 0 underneath

    // ── Daylight: white tops, blue-grey bellies ──
    // a clear blue overhead, paling toward the horizon, then the page colour below the first screen
    vec3 hazeL = mix(vec3(0.800, 0.859, 0.945), vec3(0.890, 0.922, 0.969), smoothstep(0.0, 0.65, py));
    hazeL = mix(hazeL, vec3(0.961, 0.965, 0.976), smoothstep(0.8, 1.35, py));
    hazeL = mix(vec3(0.961, 0.965, 0.976), hazeL, 0.35 + 0.65 * uStrength);
    // bright white bodies; only the shaded undersides turn blue-grey
    vec3 cloudL = mix(vec3(0.690, 0.737, 0.835), vec3(1.0, 1.0, 1.0), smoothstep(0.05, 0.65, lit));
    vec3 colL = mix(hazeL, cloudL, d);

    // ── Night: a moon in the upper right that lights the cloud edges ──
    vec3 skyD = mix(vec3(0.118, 0.169, 0.267), vec3(0.165, 0.247, 0.380), smoothstep(0.0, 0.45, py));
    skyD = mix(skyD, vec3(0.086, 0.102, 0.137), smoothstep(0.6, 1.0, py));
    skyD = mix(skyD, vec3(0.039, 0.039, 0.043), smoothstep(0.95, 1.4, py));
    skyD *= mix(0.6, 1.0, smoothstep(0.0, 0.4, uv.x)); // the left edge falls into shadow

    vec2 moonPos = vec2(0.80 * aspect, 0.20);
    float md = length(base - moonPos);
    float moonR = 0.045;
    float halo = exp(-md * 5.0) * 0.35 + exp(-md * 22.0) * 0.25; // moonlight scattered in the air
    skyD += vec3(0.55, 0.62, 0.75) * halo * uStrength;
    // the disc itself, with faint maria so it reads as a real moon
    float disc = 1.0 - smoothstep(moonR - 0.003, moonR, md);
    float maria = fbm((base - moonPos) * 40.0 + 3.0);
    vec3 moonCol = vec3(0.93, 0.94, 0.97) - vec3(0.12, 0.11, 0.08) * smoothstep(0.45, 0.75, maria);
    skyD = mix(skyD, moonCol, disc * uStrength);

    // behind app screens the night sky sinks toward black so text stays calm
    skyD = mix(vec3(0.039, 0.039, 0.043), skyD, 0.3 + 0.7 * uStrength);
    float moonLight = exp(-md * 3.0);           // clouds near the moon catch silver light
    vec3 cloudD = mix(vec3(0.20, 0.235, 0.30), vec3(0.42, 0.47, 0.56), lit);
    cloudD += vec3(0.30, 0.32, 0.36) * moonLight * lit;
    vec3 colD = mix(skyD, cloudD, d * 0.9);

    // A few faint stars in the clear patches of the night sky; they scroll with it
    vec2 sp = vec2(uv.x * aspect, py) * 150.0;
    vec2 cell = floor(sp);
    float h = hash(cell);
    vec2 offs = vec2(hash(cell + 7.1), hash(cell + 3.7)) - 0.5;
    float dist = length(fract(sp) - 0.5 - offs * 0.6);
    float star = step(0.9965, h) * (1.0 - smoothstep(0.0, 0.28, dist));
    star *= 0.55 + 0.45 * sin(t * 1.3 + h * 200.0);
    star *= (1.0 - d * 1.6) * (1.0 - smoothstep(0.3, 1.25, py)) * uStrength;
    colD += vec3(0.85, 0.88, 1.0) * max(star, 0.0) * 0.7;

    vec3 col = mix(colL, colD, uDark);

    // ── The opening: we start inside a cloud and fly out of it ──
    // A near layer that grows outward from the centre (it rushes past the camera)
    // while a clear hole opens in the middle and spreads to the edges.
    if (uIntro < 1.0) {
      float rush = mix(1.0, 5.0, eased * eased);
      vec2 nq = centre + (base - centre) / rush;
      float nf = fbm(nq * 2.4 + vec2(9.1, 3.7));
      float nf2 = fbm(nq * 2.4 + vec2(9.16, 3.75));
      float r = length((base - centre) * vec2(1.0, 1.3));
      float opening = eased * 1.9;
      float hole = smoothstep(opening - 0.35, opening + 0.1, r);
      float near = smoothstep(0.32, 0.62, nf) * hole;
      near = max(near, 1.0 - smoothstep(0.0, 0.22, uIntro)); // the very first frames are all cloud
      near *= 1.0 - smoothstep(0.75, 1.0, uIntro);
      float nlit = 0.5 + 0.5 * clamp((nf - nf2) * 6.0, -1.0, 1.0);
      vec3 fogL = mix(vec3(0.82, 0.86, 0.93), vec3(1.0), nlit);
      vec3 fogD = mix(vec3(0.16, 0.19, 0.25), vec3(0.40, 0.45, 0.54), nlit);
      col = mix(col, mix(fogL, fogD, uDark), clamp(near, 0.0, 1.0));
    }

    // a whisper of dither stops banding in the long dark gradient
    col += (hash(gl_FragCoord.xy + fract(t)) - 0.5) / 255.0;
    gl_FragColor = vec4(col, 1.0);
  }
`;
