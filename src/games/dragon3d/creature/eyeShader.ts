/**
 * Living eyes of the big dragon, after Igor Bondarenko's face shader (fork zestranec/v-slot).
 * Everything is measured in the space of the sculpted skull (tools/sculpt/shape.py: x outwards,
 * y to the snout, z up): the eyeball sits at (1.66, 2.62, 2.14) on both cheeks.
 */
export const eyeParts = /* glsl */ `
  varying vec3 vSculpt;
  uniform vec4 uEyes[2]; // aim across, aim up, lid 0..1, width of the pupil 0..1
  const vec3 SOCKET = vec3(1.66, 2.62, 2.14);
  vec2 socketChart(vec3 s) { return vec2(.91 * (s.y - .21) - .42 * (s.x - .56), s.z - .01 + .115 * s.y); }
  // lower and upper lid; both follow the iris a little and meet at a seam
  vec2 lidEdges(vec2 p, vec4 gaze) {
    float arc = sqrt(max(0., 1. - p.x * p.x * 2.32));
    return arc * mix(vec2(-.343 + .035 * gaze.y, .366 + .054 * gaze.y), vec2(-.102 + .038 * gaze.y), gaze.z);
  }
`;

/** Rolls the sculpted lids over the eyeball. Only the skull (its half of the atlas) has eyes. */
export const eyeLids = /* glsl */ `
  vSculpt = (uSculpt * vec4(position, 1.)).xyz;
  if (aLift > .99 && uv.y > .66667 && uv.x < .5 && vSculpt.y > .05) {
    float side = sign(vSculpt.x);
    vec3 eye = vec3(abs(vSculpt.x), vSculpt.yz) - SOCKET;
    if (dot(eye, eye) < 1.21) {
      vec4 gaze = side > 0. ? uEyes[0] : uEyes[1];
      vec2 p = socketChart(eye);
      vec2 lids = lidEdges(p, gaze);
      float rim = smoothstep(.18, .38, abs(p.y)) * (1. - smoothstep(.58, .98, length(eye)));
      rim *= smoothstep(.02, .38, eye.x) * (1. - smoothstep(.41, .81, abs(p.x)));
      float roll = p.y > 0. ? lids.y - .366 : lids.x + .343;
      transformed += uPacked * vec3(side * .095 * rim * gaze.z, 0., .67 * rim * roll);
    }
  }
`;

export const eyeball = /* glsl */ `
  vec3 socket = vec3(abs(vSculpt.x), vSculpt.yz) - SOCKET;
  if (dot(socket, socket) < .64 && socket.x > -.09) {
    float side = sign(vSculpt.x);
    vec4 gaze = side > 0. ? uEyes[0] : uEyes[1];
    float aa = clamp(.36 * length(fwidth(vSculpt)), .008, .085);
    vec2 p = socketChart(socket);
    vec2 lids = lidEdges(p, gaze);
    float edge = 1. - smoothstep(.645, .745, length(socket));
    float aperture = min(lids.y - p.y, p.y - lids.x);
    float open = smoothstep(-aa, aa, aperture) * smoothstep(-.075, .13, socket.x);
    open *= (1. - smoothstep(.86, .988, gaze.z)) * (1. - smoothstep(.57, .657, abs(p.x)));

    // the iris turns inside the still cornea: seen flatter towards the corners
    vec3 sphere = normalize(socket);
    vec3 axis = normalize(vec3(.92, .392, 0.) + vec3(-.392, .92, 0.) * (-side * .52 * gaze.x) + vec3(0., 0., .32 * gaze.y));
    vec3 right = normalize(vec3(-axis.y, axis.x, 0.));
    vec2 q = .62 * vec2(dot(sphere, right), dot(sphere, cross(axis, right)));
    float r = length(q), a = atan(q.y, q.x + .00001);
    float rays = .23 * sin(27. * a + 1.8 * sin(11. * a)) + .16 * sin(13. * a - r * 9.);
    float slit = abs(q.x) - (.05 + .11 * gaze.w) * (1. - 6.8 * q.y * q.y);
    vec3 iris = mix(vec3(2.06, .87, .072), vec3(.37, .061, .004), smoothstep(.12, .43, r - rays * .12));
    iris *= (1. + rays) * (.42 + .58 * smoothstep(0., .079, slit)) * (1. - .94 * smoothstep(.356, .49, r));
    iris *= (.19 + .81 * smoothstep(-.02, .25, lids.y - p.y)) * (.48 + .52 * smoothstep(0., .068, aperture)); // shade of the lids
    iris = mix(vec3(.006, .0014, .001), iris, smoothstep(-aa, aa, slit));

    // wet cornea: night sky above, a hard glint of the key light, fire below
    vec3 eyeN = normalize(uEyeToWorld * vec3(side * socket.x, socket.yz));
    vec3 eyeV = normalize(vViewPosition);
    vec3 ray = reflect(-eyeV, eyeN);
    float frost = pow(1. - saturate(dot(eyeN, eyeV)), 3.);
    float key = max(0., dot(ray, uSun));
    iris += vec3(.16, .28, .52) * smoothstep(.08, .58, ray.y) * (.14 + .65 * frost);
    iris += vec3(1., .94, .8) * (3.8 * pow(key, 240.) + .14 * pow(key, 32.));
    iris += vec3(1., .23, .025) * (.08 + .58 * uFlame) * smoothstep(.22, .82, -ray.y);
    iris += vec3(.49, .29, .15) * (1. - smoothstep(0., .04 + aa, abs(p.y - lids.x - .022))) * saturate(eyeN.z); // tear line

    float fold = smoothstep(.006, .106, -aperture);
    vec3 lid = vec3(.192, .027, .014) * (.27 + .73 * saturate(dot(normal, uSun))) * (.16 + .84 * fold);
    lid = mix(outgoingLight, lid, 1. - smoothstep(.315, .445, abs(p.y)));
    outgoingLight = mix(outgoingLight, mix(lid, iris, open), edge);
  }
`;
