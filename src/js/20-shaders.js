// ---------------------------------------------------------------------------
// GLSL sources. The lighting fragment chunk is shared by world, kelp, fish and shark.
// ---------------------------------------------------------------------------
const GLSL_CAUSTIC = `
float caustic(vec2 uv, float time) {
  vec2 p = mod(uv * 6.28318530718, 6.28318530718) - 250.0;
  vec2 i = p;
  float c = 1.0;
  float inten = 0.005;
  for (int n = 0; n < 4; n++) {
    float t = time * (1.0 - (3.5 / float(n + 1)));
    i = p + vec2(cos(t - i.x) + sin(t + i.y), sin(t - i.y) + cos(t + i.x));
    c += 1.0 / length(vec2(p.x / (sin(i.x + t) / inten), p.y / (cos(i.y + t) / inten)));
  }
  c /= 4.0;
  c = 1.17 - pow(c, 1.4);
  return clamp(pow(abs(c), 7.0), 0.0, 1.35);
}
float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
`;

const GLSL_LIGHT_CHUNK = `
float causticLighting(vec2 p, float t) {
  return caustic(p * 0.085, t * 0.5);
}
`;

const LIGHTING_FS = `
#version 300 es
precision highp float;

in vec3 vPos;
in vec3 vN;
in vec3 vColor;
in vec4 vParams;

uniform vec3 uCamPos;
uniform vec3 uCamFwd;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uAmbTop;
uniform vec3 uAmbBot;
uniform vec3 uFogColor;
uniform vec3 uLampColor;
uniform float uCaveZone;
uniform float uTime;
uniform float uFogDensity;
uniform float uSunFade;
uniform float uLampRange;
uniform float uLampPower;
uniform vec4 uLightPos[12];
uniform vec4 uLightCol[12];

out vec4 outColor;
${GLSL_CAUSTIC}
${GLSL_LIGHT_CHUNK}

void main() {
  vec3 N = normalize(vN);
  vec3 V = normalize(uCamPos - vPos);
  vec3 base = vColor;
  // World-space cave mask: the grotto stays dark and un-sunlit even when viewed from outside.
  // Only front-facing interior surfaces (and only when seen from inside/at the mouth) use the dark cave grade.
  // Back faces glimpsed through gaps in the exterior boulders shade as ordinary sunlit slate rock.
  float caveFacing = smoothstep(-0.2, 0.15, dot(normalize(vN), V));
  float caveMask = uCaveZone * smoothstep(21.5, 26.0, vPos.x) * smoothstep(8.5, 13.0, -vPos.z) * caveFacing;
  vec3 ambTop = mix(uAmbTop, vec3(0.03, 0.048, 0.075), caveMask);
  vec3 ambBot = mix(uAmbBot, vec3(0.011, 0.017, 0.026), caveMask);
  vec3 lit = base * mix(ambBot, ambTop, clamp(N.y * 0.5 + 0.5, 0.0, 1.0));

  float ndl = max(dot(N, uSunDir), 0.0);
  vec3 sun = uSunColor * (uSunFade * (1.0 - 0.95 * caveMask));
  lit += base * sun * ndl * 0.7;

  float cw = vParams.y * smoothstep(0.05, 0.7, N.y) * exp(-max(vPos.y, 0.0) * 0.055);
  if (cw > 0.001) {
    float c = causticLighting(vPos.xz, uTime + vPos.y * 0.03);
    lit += base * sun * (0.25 + 0.75 * ndl) * c * cw * 0.62;
  }

  // Static local lights (lanterns, bioluminescent clusters)
  for (int i = 0; i < 12; i++) {
    float radius = uLightPos[i].w;
    if (radius <= 0.0) continue;
    vec3 L = uLightPos[i].xyz - vPos;
    float d = length(L);
    float att = clamp(1.0 - d / radius, 0.0, 1.0);
    att = pow(att, 2.3);
    float wrap = max(dot(N, L / max(d, 0.001)), 0.0) * 0.78 + 0.22;
    lit += base * uLightCol[i].rgb * uLightCol[i].a * att * wrap;
  }

  // Diver's lamp: a soft spot that reveals the cave.
  vec3 toLamp = uCamPos - vPos;
  float ld = length(toLamp);
  vec3 Ld = toLamp / max(ld, 0.001);
  float cone = smoothstep(0.42, 0.88, dot(-Ld, uCamFwd));
  float lampAtt = clamp(1.0 - ld / uLampRange, 0.0, 1.0);
  lampAtt *= lampAtt;
  float lampDiff = max(dot(N, Ld), 0.0) * 0.82 + 0.18;
  lit += base * uLampColor * (cone * lampAtt * lampDiff * uLampPower);

  // Wet specular highlights
  vec3 H = normalize(uSunDir + V);
  float sp = pow(max(dot(N, H), 0.0), 42.0) * vParams.z;
  lit += sun * sp * 0.32;
  vec3 H2 = normalize(Ld + V);
  lit += uLampColor * pow(max(dot(N, H2), 0.0), 36.0) * vParams.z * cone * lampAtt * uLampPower * 0.45;

  // Emissive matter pulses gently
  float pulse = 0.84 + 0.16 * sin(uTime * 1.7 + vPos.x * 1.9 + vPos.z * 2.3 + vPos.y * 1.3);
  lit += base * vParams.x * pulse;

  float d = length(vPos - uCamPos);
  float fd = mix(uFogDensity, 0.06, caveMask);
  float f = d * fd;
  float fog = 1.0 - exp(-f * f);
  vec3 fogCol = mix(uFogColor, vec3(0.005, 0.011, 0.02), caveMask);
  lit = mix(lit, fogCol, clamp(fog, 0.0, 1.0));

  outColor = vec4(clamp(lit, 0.0, 1.0), 1.0);
}
`;

// --- World geometry (terrain, wreck, cave, decor) ---------------------------
const WORLD_VS = `#version 300 es
precision highp float;
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNormal;
layout(location=2) in vec3 aColor;
layout(location=3) in vec4 aParams;

uniform mat4 uProj;
uniform mat4 uView;
uniform float uTime;

out vec3 vPos;
out vec3 vN;
out vec3 vColor;
out vec4 vParams;

void main() {
  vec3 p = aPos;
  float ph = uTime * 1.5 + aPos.x * 0.45 + aPos.z * 0.31;
  p.x += aParams.w * sin(ph);
  p.z += aParams.w * cos(ph * 0.83 + 1.3);
  p.y += aParams.w * 0.28 * sin(ph * 1.31);
  vPos = p;
  vN = normalize(aNormal);
  vColor = aColor;
  vParams = aParams;
  gl_Position = uProj * uView * vec4(p, 1.0);
}
`;

// --- Fish school (instanced) ------------------------------------------------
const FISH_VS = `#version 300 es
precision highp float;
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNormal;
layout(location=2) in vec3 aColor;
layout(location=4) in vec3 iPos;
layout(location=5) in vec4 iData; // scale, phase, tail amplitude, body bend
layout(location=6) in vec3 iTint;
layout(location=7) in vec3 iFwd;
layout(location=8) in vec3 iUp;

uniform mat4 uProj;
uniform mat4 uView;
uniform float uTime;

out vec3 vPos;
out vec3 vN;
out vec3 vColor;
out vec4 vParams;

void main() {
  vec3 local = aPos;
  float tailW = smoothstep(0.06, 0.42, 0.14 - aPos.x);
  float wave = sin(uTime * 12.0 + iData.y - aPos.x * 7.5) * iData.z * tailW;
  local.z += wave;
  float bend = iData.w * (0.14 - aPos.x) * (0.14 - aPos.x);
  local.z += bend;

  vec3 f = normalize(iFwd);
  vec3 r = normalize(cross(f, iUp));
  vec3 u = cross(r, f);
  float s = iData.x;
  vec3 wp = iPos + (f * local.x + u * local.y + r * local.z) * s;
  vec3 wn = normalize(f * aNormal.x + u * aNormal.y + r * aNormal.z);

  vPos = wp;
  vN = wn;
  vColor = aColor * iTint;
  vParams = vec4(0.0, 0.0, 0.55, 0.0);
  gl_Position = uProj * uView * vec4(wp, 1.0);
}
`;

// --- Kelp (instanced ribbons, vertex-animated) ------------------------------
const KELP_VS = `#version 300 es
precision highp float;
layout(location=0) in vec3 aPos; // side (-1..1), raw v, frond id (0 main, -1/+1 side fronds, 2 stipe)
layout(location=4) in vec3 iBase;
layout(location=5) in vec4 iShape; // height, width, phase, yaw
layout(location=6) in vec3 iTint;
layout(location=7) in vec2 iBend;

uniform mat4 uProj;
uniform mat4 uView;
uniform float uTime;

out vec3 vPos;
out vec3 vN;
out vec3 vColor;
out vec4 vParams;

void main() {
  float side = aPos.x;
  float rawV = aPos.y;
  float frond = aPos.z;
  float height = iShape.x;
  float width = iShape.y;
  float phase = iShape.z;
  float yaw = iShape.w;
  vec2 wd = vec2(cos(yaw), sin(yaw));

  float v = rawV;
  float wf = 1.0;
  float lateral = 0.0;
  float ph = phase;
  if (frond > 0.5 && frond < 1.5) {
    wf = 0.58; ph = phase + 1.9; lateral = 0.03 + 0.34 * v;
  } else if (frond < -0.5 && frond > -1.5) {
    wf = 0.52; ph = phase + 3.4; lateral = -(0.03 + 0.3 * v);
  } else if (frond > 1.5) {
    wf = 0.115; ph = phase + 0.4; lateral = 0.0;
  }

  // All ribbons share one root at the seabed; the base flares into a holdfast-like clump.
  float baseBulb = (1.0 - smoothstep(0.0, 0.085, v)) * 0.85;
  float blade = 0.16 + 0.84 * pow(max(sin(v * 3.14159), 0.0), 0.6);
  blade *= 0.88 + 0.12 * sin(v * 49.0 + phase * 2.0);
  float widthScale = (frond > 1.5) ? 1.0 : (blade + baseBulb);

  float yawF = yaw + ((frond > 0.5 && frond < 1.5) ? 0.6 : ((frond < -0.5 && frond > -1.5) ? -0.6 : 0.0));
  vec2 wd2 = vec2(cos(yawF), sin(yawF));

  float swayX = iBend.x * v * v * 2.2
    + sin(uTime * 0.72 + ph + v * 2.5) * (0.14 + 0.8 * v)
    + sin(uTime * 1.55 + ph * 1.7 + v * 5.4) * 0.15 * v;
  float swayZ = iBend.y * v * v * 2.2
    + cos(uTime * 0.61 + ph * 1.3 + v * 2.1) * (0.12 + 0.68 * v)
    + cos(uTime * 1.31 + ph * 0.6 + v * 4.3) * 0.12 * v * v;

  vec3 p = iBase;
  p.y += v * height;
  p.xz += wd * (lateral * width) + wd2 * (side * width * wf * widthScale);
  p.x += swayX;
  p.z += swayZ;
  p.y -= abs(lateral) * 0.35 * v;

  vec3 n = normalize(vec3(wd2.x * side * 0.62, 0.78, wd2.y * side * 0.62));
  float shade = mix(0.24, 1.04, smoothstep(0.0, 0.62, v));
  if (frond > 1.5) shade *= 0.58;
  else if (frond > 0.5 || frond < -0.5) shade *= 0.9 + 0.1 * sin(v * 31.0 + phase);

  vColor = iTint * shade;
  vPos = p;
  vN = n;
  vParams = vec4(0.045, 0.32, 0.2, 0.0);
  gl_Position = uProj * uView * vec4(p, 1.0);
}
`;

// --- Shark (single mesh, model matrix supplied) -----------------------------
const SHARK_VS = `#version 300 es
precision highp float;
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNormal;
layout(location=2) in vec3 aColor;
layout(location=3) in vec4 aParams;

uniform mat4 uProj;
uniform mat4 uView;
uniform mat4 uModel;
uniform float uTime;
uniform float uPhase;

out vec3 vPos;
out vec3 vN;
out vec3 vColor;
out vec4 vParams;

void main() {
  vec3 p = aPos;
  float tailW = smoothstep(0.5, 2.5, -aPos.x - 0.05);
  p.z += sin(uTime * 3.1 + uPhase - aPos.x * 1.7) * 0.24 * tailW;
  p.y += sin(uTime * 3.1 + uPhase - aPos.x * 1.7 + 1.2) * 0.035 * tailW;
  vec4 wp = uModel * vec4(p, 1.0);
  vec3 wn = normalize(mat3(uModel) * aNormal);
  vPos = wp.xyz;
  vN = wn;
  vColor = aColor;
  vParams = vec4(aParams.x, 0.3, 0.42, 0.0);
  gl_Position = uProj * uView * wp;
}
`;

// --- Water surface seen from below ------------------------------------------
const SURFACE_VS = `#version 300 es
precision highp float;
layout(location=0) in vec3 aPos;
uniform mat4 uProj;
uniform mat4 uView;
uniform float uTime;
out vec3 vPos;
out vec3 vN;
void main() {
  vec2 p = aPos.xz;
  float h = 0.55 * sin(p.x * 0.19 + uTime * 0.9) + 0.35 * sin(p.y * 0.23 - uTime * 0.7)
          + 0.22 * sin((p.x + p.y) * 0.37 + uTime * 1.3);
  float dx = 0.55 * 0.19 * cos(p.x * 0.19 + uTime * 0.9) + 0.22 * 0.37 * cos((p.x + p.y) * 0.37 + uTime * 1.3);
  float dz = 0.35 * 0.23 * cos(p.y * 0.23 - uTime * 0.7) + 0.22 * 0.37 * cos((p.x + p.y) * 0.37 + uTime * 1.3);
  vec3 wp = vec3(p.x, 22.0 + h, p.y);
  vPos = wp;
  vN = normalize(vec3(-dx, 1.0, -dz));
  gl_Position = uProj * uView * vec4(wp, 1.0);
}
`;
const SURFACE_FS = `#version 300 es
precision highp float;
in vec3 vPos;
in vec3 vN;
uniform vec3 uCamPos;
uniform vec3 uSunDir;
uniform vec3 uFogColor;
uniform float uTime;
uniform float uFogDensity;
uniform float uSunFade;
out vec4 outColor;
${GLSL_CAUSTIC}
void main() {
  vec3 N = normalize(vN);
  vec3 V = normalize(uCamPos - vPos);
  float ndv = max(dot(N, V), 0.0);
  float fres = pow(1.0 - ndv, 2.0);
  float c = caustic(vPos.xz * 0.052, uTime * 0.5);
  vec3 deepCol = vec3(0.015, 0.17, 0.23);
  vec3 brightCol = vec3(0.36, 0.70, 0.73);
  vec3 col = mix(deepCol, brightCol, clamp(0.18 + fres * 0.6 + c * 0.26, 0.0, 1.0));
  col += vec3(0.80, 0.95, 0.90) * c * 0.36;
  vec3 R = reflect(-V, N);
  float glint = pow(max(dot(R, uSunDir), 0.0), 22.0);
  col += vec3(1.0, 0.96, 0.85) * glint * 0.55;
  float d = length(vPos - uCamPos);
  float f = d * uFogDensity * 1.15;
  col = mix(col, uFogColor * 1.9 + vec3(0.02, 0.07, 0.08), clamp(1.0 - exp(-f * f), 0.0, 1.0) * 0.55);
  col = mix(col, col * 0.22, 1.0 - uSunFade);
  outColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
`;

// --- Additive glow sprites / marine snow / bubbles / god rays ---------------
const GLOW_VS = `#version 300 es
precision highp float;
layout(location=0) in vec2 aCorner;
layout(location=1) in vec3 iPos;
layout(location=2) in vec4 iData; // size, phase, extra, extra
layout(location=3) in vec4 iColor;
uniform mat4 uProj;
uniform mat4 uView;
uniform float uTime;
out vec2 vUV;
out vec4 vColor;
out float vDist;
void main() {
  vec3 p = iPos;
  float ph = iData.y;
  p += 0.08 * vec3(sin(uTime * 0.43 + ph * 3.1), sin(uTime * 0.35 + ph * 1.7) * 0.6, cos(uTime * 0.39 + ph * 2.3));
  vec4 mv = uView * vec4(p, 1.0);
  float size = iData.x * (0.86 + 0.14 * sin(uTime * 1.7 + ph * 4.0));
  mv.xy += aCorner * size;
  gl_Position = uProj * mv;
  vUV = aCorner;
  vColor = iColor;
  vDist = length(mv.xyz);
}
`;
const GLOW_FS = `#version 300 es
precision highp float;
in vec2 vUV;
in vec4 vColor;
in float vDist;
uniform float uFogDensity;
uniform float uGlowFade;
out vec4 outColor;
void main() {
  float r = length(vUV);
  float a = pow(clamp(1.0 - r, 0.0, 1.0), 2.6);
  float f = vDist * uFogDensity * 0.85;
  float fog = exp(-f * f);
  outColor = vec4(vColor.rgb * vColor.a * a * fog * uGlowFade, 1.0);
}
`;

const SNOW_VS = `#version 300 es
precision highp float;
layout(location=0) in vec2 aCorner;
layout(location=1) in vec4 iSeed; // random xyz 0..1, size
uniform mat4 uProj;
uniform mat4 uView;
uniform vec3 uCamPos;
uniform float uTime;
out vec2 vUV;
out float vAlpha;
out float vDist;
void main() {
  vec3 box = vec3(52.0, 38.0, 52.0);
  vec3 drift = vec3(sin(uTime * 0.11 + iSeed.x * 6.0) * 1.2 + uTime * 0.22,
                    -uTime * 0.10 + sin(uTime * 0.3 + iSeed.y * 9.0) * 0.4,
                    cos(uTime * 0.09 + iSeed.z * 5.0) * 1.2);
  vec3 p = iSeed.xyz * box;
  p = mod(p + drift - uCamPos + box * 0.5, box) - box * 0.5 + uCamPos;
  vec4 mv = uView * vec4(p, 1.0);
  float size = iSeed.w * (0.78 + 0.22 * sin(uTime * 1.1 + iSeed.x * 20.0));
  mv.xy += aCorner * size;
  gl_Position = uProj * mv;
  float d = length(p - uCamPos);
  vUV = aCorner;
  vDist = length(mv.xyz);
  vAlpha = smoothstep(0.5, 1.8, d) * (1.0 - smoothstep(18.0, 26.0, d));
}
`;
const SNOW_FS = `#version 300 es
precision highp float;
in vec2 vUV;
in float vAlpha;
in float vDist;
uniform float uFogDensity;
uniform float uSnowAlpha;
out vec4 outColor;
void main() {
  float r = length(vUV);
  float a = pow(clamp(1.0 - r, 0.0, 1.0), 2.0);
  float f = vDist * uFogDensity * 0.8;
  float fog = exp(-f * f);
  outColor = vec4(vec3(0.62, 0.88, 0.90) * a * vAlpha * fog * uSnowAlpha, 1.0);
}
`;

const BUBBLE_VS = `#version 300 es
precision highp float;
layout(location=0) in vec2 aCorner;
layout(location=1) in vec3 iPos;
layout(location=2) in vec4 iData; // size, phase, wobble, extra
layout(location=3) in vec4 iColor;
uniform mat4 uProj;
uniform mat4 uView;
uniform float uTime;
out vec2 vUV;
out vec4 vColor;
out float vDist;
void main() {
  vec4 mv = uView * vec4(iPos, 1.0);
  mv.xy += aCorner * iData.x;
  gl_Position = uProj * mv;
  vUV = aCorner;
  vColor = iColor;
  vDist = length(mv.xyz);
}
`;
const BUBBLE_FS = `#version 300 es
precision highp float;
in vec2 vUV;
in vec4 vColor;
in float vDist;
uniform float uFogDensity;
out vec4 outColor;
void main() {
  float r = length(vUV);
  float ring = (1.0 - smoothstep(0.82, 1.0, r)) * smoothstep(0.5, 0.88, r);
  float fill = (1.0 - smoothstep(0.78, 1.0, r)) * 0.045;
  float hi = exp(-pow((vUV.x + 0.32) * 6.0, 2.0) - pow((vUV.y - 0.34) * 6.0, 2.0));
  vec3 col = vColor.rgb * (ring * 0.5 + fill) + vec3(0.72, 0.92, 1.0) * hi * 1.15;
  float f = vDist * uFogDensity * 0.85;
  float fog = exp(-f * f);
  outColor = vec4(col * vColor.a * 0.8 * fog, 1.0);
}
`;

const RAY_VS = `#version 300 es
precision highp float;
layout(location=0) in vec2 aCorner;
layout(location=1) in vec3 iBase;
layout(location=2) in vec4 iDim; // width, height, phase, intensity
layout(location=3) in vec3 iTint;
uniform mat4 uProj;
uniform mat4 uView;
uniform vec3 uCamPos;
uniform vec3 uSunDir;
out vec2 vUV;
out float vPhase;
out vec3 vTint;
out float vIntensity;
out float vDist;
void main() {
  float u = aCorner.x;
  float v = 0.5 - 0.5 * aCorner.y;
  vec3 down = normalize(vec3(-uSunDir.x * 0.55, -1.0, -uSunDir.z * 0.55));
  vec3 top = iBase;
  vec3 center = top + down * (iDim.y * 0.5);
  vec3 right = normalize(cross(down, uCamPos - center));
  float width = iDim.x * 0.62 * (0.42 + 0.88 * v);
  vec3 p = top + down * (v * iDim.y) + right * (u * width);
  vUV = vec2(u, v);
  vPhase = iDim.z;
  vTint = iTint;
  vIntensity = iDim.w;
  vDist = length(uCamPos - p);
  gl_Position = uProj * uView * vec4(p, 1.0);
}
`;
const RAY_FS = `#version 300 es
precision highp float;
in vec2 vUV;
in float vPhase;
in vec3 vTint;
in float vIntensity;
in float vDist;
uniform float uTime;
uniform float uFogDensity;
uniform float uSunFade;
out vec4 outColor;
void main() {
  float edge = pow(1.0 - smoothstep(0.02, 1.0, abs(vUV.x)), 2.0);
  float streak = 0.52 + 0.48 * sin(vUV.x * 8.0 + vPhase * 17.0 + sin(vUV.y * 4.0 + uTime * 0.33 + vPhase * 6.0) * 1.8);
  float streak2 = 0.68 + 0.32 * sin(vUV.x * 19.0 - vPhase * 9.0 + vUV.y * 1.6 + uTime * 0.21);
  float vert = smoothstep(0.0, 0.12, vUV.y) * (1.0 - smoothstep(0.66, 1.0, vUV.y));
  float f = vDist * uFogDensity * 0.7;
  float fade = exp(-f * f);
  float a = edge * (0.45 + 0.55 * streak) * streak2 * vert * vIntensity * fade * uSunFade * 0.34;
  outColor = vec4(vTint * a, 1.0);
}
`;

// --- Post-processing --------------------------------------------------------
const FS_TRI_VS = `#version 300 es
precision highp float;
layout(location=0) in vec2 aPos;
out vec2 vUV;
void main() {
  vUV = aPos * 0.5 + 0.5;
  gl_Position = vec4(aPos, 0.0, 1.0);
}
`;

const BRIGHT_FS = `#version 300 es
precision highp float;
in vec2 vUV;
uniform sampler2D uScene;
out vec4 outColor;
void main() {
  vec3 c = texture(uScene, vUV).rgb;
  float lum = dot(c, vec3(0.299, 0.587, 0.114));
  float k = smoothstep(0.72, 0.97, lum);
  outColor = vec4(c * k, 1.0);
}
`;

const BLUR_FS = `#version 300 es
precision highp float;
in vec2 vUV;
uniform sampler2D uTex;
uniform vec2 uDir;
out vec4 outColor;
void main() {
  vec3 c = texture(uTex, vUV).rgb * 0.227027;
  c += (texture(uTex, vUV + uDir * 1.384615).rgb + texture(uTex, vUV - uDir * 1.384615).rgb) * 0.316216;
  c += (texture(uTex, vUV + uDir * 3.230769).rgb + texture(uTex, vUV - uDir * 3.230769).rgb) * 0.070270;
  outColor = vec4(c, 1.0);
}
`;

const COMPOSITE_FS = `#version 300 es
precision highp float;
in vec2 vUV;
uniform sampler2D uScene;
uniform sampler2D uBloom;
uniform vec2 uResolution;
uniform float uTime;
uniform float uBloomStrength;
uniform float uCave;
uniform float uExposure;
out vec4 outColor;
float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
void main() {
  vec2 uv = vUV;
  float w = 0.00075 + 0.0004 * uCave;
  uv += vec2(sin(uv.y * 21.0 + uTime * 0.85), cos(uv.x * 17.0 - uTime * 0.75)) * w;
  vec3 c = texture(uScene, uv).rgb;
  vec3 b = texture(uBloom, uv).rgb;
  c += b * uBloomStrength;
  c *= uExposure;
  c = pow(max(c, 0.0), vec3(0.96));
  c = mix(c, c * vec3(0.95, 1.0, 1.035) + vec3(0.0, 0.008, 0.013), 0.85 * (1.0 - uCave));
  vec2 q = vUV - 0.5;
  float vig = smoothstep(0.32, 0.86, length(q * vec2(1.0, 0.9)));
  c *= 1.0 - vig * 0.46;
  c += (hash12(vUV * uResolution + fract(uTime) * 91.7) - 0.5) * 0.016;
  outColor = vec4(clamp(c, 0.0, 1.0), 1.0);
}
`;
