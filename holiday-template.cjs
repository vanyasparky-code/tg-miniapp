const SLUG = "gift_under_tree";
const MODEL = "alibaba/happy-wan/reference-to-video";
const ASSETS = "/assets/templates/gift-under-tree";

function options(input = {}) {
  return {
    character: input.character === "santa" ? "santa" : "ded_moroz",
    camera: input.camera === "handheld" ? "handheld" : "static",
  };
}

function prompt(input, giftCount = 1) {
  const characterImage = giftCount + 2;
  const giftReferences = Array.from({length: giftCount}, (_, i) => `Gift ${i + 1} = image ${i + 2}`).join(", ");
  const slotEnd = giftCount >= 4 ? 12.5 : 12;
  const timedGifts = Array.from({length: giftCount}, (_, i) => {
    const start = (3 + (slotEnd - 3) * i / giftCount).toFixed(1);
    const end = (3 + (slotEnd - 3) * (i + 1) / giftCount).toFixed(1);
    return `${start}–${end}s: reach into sack, extract gift ${i + 1} (image ${i + 2}), place it on floor, release.`;
  }).join("\n");
  const delivery = giftCount === 1 ? "5–9 seconds: open the sack and visibly pull out the gift from image 2. 9–12 seconds: gently place it under the tree and release it." : `3–${giftCount >= 4 ? 12.5 : 12} seconds: open the sack and perform exactly ${giftCount} consecutive reach, extract, place and release actions in reference order (${giftReferences}). Each gift must fully emerge from the sack and rest on the floor before starting the next. Allocate roughly equal time to each gift, stay crouched beside the tree and work briskly with natural continuous movements. Arrange them side by side or in available spaces, never stack them where they obscure each other. All ${giftCount} gifts must be placed before departure.\n${timedGifts}`;
  const { character, camera } = options(input);
  const identity = character === "santa"
    ? "Santa Claus: match the character reference's face, white beard, round glasses, red hat with white pompom, red jacket and trousers, white fur trim, black belt, black boots, white gloves and red gift sack."
    : "Slavic Ded Moroz: match the character reference's face, long white beard, embroidered red hat, ankle-length red coat with silver embroidery and white fur trim, red mittens, light-colored boots, ornate silver staff and embroidered red gift sack. He must retain the long coat and hat from the reference, not change into a Santa suit. He sets his staff upright beside him, securely leaning against a suitable surface, before handling the sack and gift with both hands. Before disappearing, he retrieves the staff. Track the staff continuously; it never duplicates or floats.";
  const cameraInstruction = camera === "handheld"
    ? `SECRET HANDHELD CAMERA — AUTHENTIC IPHONE HOME VIDEO: ordinary spontaneous footage from the rear camera of a handheld iPhone, quietly filmed by a person hiding at the original viewpoint. Real smartphone video with mild optical stabilization: the room stays rigid and sharp, with small irregular wrist movements, slight roll and quick human framing corrections. The operator alternates between holding the phone almost still and making short, slightly imperfect adjustments of framing. Use the same physical viewpoint throughout. The camera moves independently of the character; it does not continuously track him.
HANDHELD TIMING:
0–2s: original wide 1x composition, small spontaneous hand adjustment when the character appears.
2–4s: a short, hesitant pinch zoom toward the character, about 1.15x, with a tiny overshoot and correction, then HOLD that framing.
4–8s: mostly hold, with occasional small unrelated wrist corrections, natural handheld micro-movement and brief settling pauses.
8–10s: when a gift is being placed, briefly tilt down and make a second short pinch zoom toward his hands and the gifts, no more than about 1.3x total. Stop zooming and hold so the objects can be seen clearly.
12–13s: a short manual zoom back to 1x, a small corrective upward tilt, then hold the wide view until the end.
Each zoom is a discrete, quick human gesture with an obvious start and stop, lasting roughly half a second, with still intervals between gestures. No continuous slow zoom, cinematic push-in/pull-out, dolly, gimbal glide, automatic subject tracking, extreme shake, artificial rhythmic vibration or room deformation. Keep the whole action visible. Natural phone auto-exposure and focus stay mostly stable; at most a brief subtle adjustment during a reframing. Preserve the existing room light and realistic smartphone depth of field. No cinematic depth-of-field effect, lens flare, added phone UI, hands, observer or watermark. The character never notices the person filming.`
    : "ABSOLUTE STATIC CAMERA LOCK — TOP PRIORITY: a rigidly mounted surveillance camera records one fixed frame for all 15 seconds. The camera's optical center, position, orientation, focal length, field of view, crop and perspective are identical in every frame to image 1. All stationary background landmarks (doorframe edges, window corners, wall junctions, furniture edges and tree trunk) retain exactly the same screen coordinates and apparent size from frame 0 to frame 15. ZERO pan, tilt, roll, dolly, push-in, pull-back, zoom, handheld shake, breathing sway, parallax, reframing, stabilization drift or focus breathing. Do not follow the character or the gift. Only the character, gift, sack and localized magical particles move inside the fixed composition. If the character approaches the edge of frame, leave the original framing untouched. No camera movement during appearance, placement, disappearance or final hold.";
  return `HAPPY WAN REFERENCE-TO-VIDEO — GIFT UNDER THE TREE — 15-SECOND PHOTOREALISTIC SINGLE TAKE

Use the ordered image references as independent visual assets. Generate one continuous real-time shot with synchronized native ambient audio. Follow the timed action beats without cuts or transitions.

CAMERA REQUIREMENT — HIGHEST PRIORITY:
${cameraInstruction}

REFERENCE ROLES:
Image 1 is the opening frame and sole room/environment reference. Start with this exact room composition, Christmas tree, furniture, decorations, lighting and aspect ratio. The visiting character is initially absent.
${giftReferences}. Each listed image is exclusively one gift object reference. Reproduce each actual product or package: same shape, proportions, colors, visible printed artwork, logos and identifying details. Do not copy the reference photographer's hand, body, furniture, room or background. Do not wrap or redesign the gift. Keep its design stable; do not invent unseen printed details.
Image ${characterImage} is ONLY the visiting character's identity, clothing and accessories reference. Do not import its black studio background, pose or studio lighting.

OUTPUT FORMAT LOCK:
Use image 1 alone to determine the output orientation and framing. A landscape room photo produces landscape video; a portrait room photo produces portrait video; a square room photo produces square video. Never use the gift or character references to determine the canvas. Start from the opening room composition without stretching, rotating, adding borders or inventing space to fit the character. Follow the selected camera requirement for subsequent framing. Scale the character naturally to fit the room.

CHARACTER IDENTITY:
${identity}
Only one visiting character. Preserve his face, beard, age, build, clothing and accessories throughout. Natural realistic scale relative to the room. His sack must be large enough for all ${giftCount} referenced gifts.

ACTION — ONE CONTINUOUS 15-SECOND SHOT:
${giftCount === 1 ? "0–2" : "0–1.5"} seconds: begin with the empty room from image 1. The character and his sack gently materialize together in a clear floor area a few short steps from the tree, with a brief restrained shimmer of warm particles. No large flash or room transformation.
${giftCount === 1 ? "2–5" : "1.5–3"} seconds: he quietly tiptoes toward the tree, slightly hunched and cautious, trying not to wake anyone. He briefly checks the room away from the camera. He never notices the observer, looks into the lens, waves or addresses the viewer.
${delivery}
Each gift retains its own shape, colors, packaging and recognizable details. Maintain continuous hand contact, realistic weight and floor contact. Never merge, duplicate, skip or replace a gift. Do not move furniture or distort the tree to create space.
${giftCount >= 4 ? "12.5–14" : "12–14"} seconds: he quietly gathers his sack and any personal accessory, takes a small step back and magically dissolves with them in the same restrained shimmer. The placed gift does NOT disappear with him. All ${giftCount} delivered gifts remain under the tree.
14–15 seconds: maintain the final wide view of the same room and all ${giftCount} delivered gifts resting motionless under the tree. The character, sack and staff if present are gone. All magical particles fade away.

CAMERA:
${cameraInstruction}

ROOM AND REALISM LOCK:
Preserve image 1's architecture, furniture positions, tree silhouette, ornaments, existing presents and original light sources. Only add the visiting character, his accessories, brief localized magical particles and all ${giftCount} delivered gifts. Do not reproduce an existing gift twice.
Integrate the character and gift into the room's existing illumination, warm tree lights, shadows, reflections, perspective and depth of field. No daylight conversion or studio lighting. Realistic fabric, beard hair, anatomy and hands. Stable room geometry and consistent gift dimensions.
No cuts, transitions, time jumps, slow motion, duplicate characters, extra gifts, floating objects, morphing packaging, cartoon rendering or CGI appearance.
Ambient room tone, soft footsteps, fabric rustle and a quiet magical shimmer only. No dialogue, laughter, narration or added music.
No captions, added text, watermarks or recording overlays. Preserve printed branding already present on the gift reference.`;
}

function characterUrl(base, input) {
  return `${base.replace(/\/$/, "")}${ASSETS}/${options(input).character}.webp`;
}

function row(base, price) {
  return {
    slug: SLUG, title: "Подарок под ёлку",
    description: "Дед Мороз или Санта тайно оставит ваш подарок под ёлкой. 15 секунд волшебства в вашей комнате.",
    video_prompt: prompt(), photo_prompt: "", price_rub: price, is_active: true,
    cover_url: `${base.replace(/\/$/, "")}${ASSETS}/cover.webp`,
    preview_video_url: `${base.replace(/\/$/, "")}${ASSETS}/preview.mp4`,
    generation_mode: "happy_wan_gift_template", required_photo_count: 2,
    photo_rules: ["Комната с ёлкой — стартовый кадр", "Подарок — фото предмета или упаковки"],
    available_resolutions: ["480p", "720p", "1080p"], photo_model: "none",
    video_model: "wan_reference", aspect_ratio: "auto", duration: 15, resolution: "480p",
  };
}

function aspectRatio({width, height}) {
  if (!(width > 0 && height > 0)) throw Error("Missing room dimensions");
  const ratio = width / height;
  const candidates = width === height ? ["1:1"] : width > height ? ["4:3", "16:9", "21:9"] : ["3:4", "9:16"];
  return candidates.reduce((best, current) => {
    const distance = value => {const [w, h] = value.split(":").map(Number); return Math.abs(Math.log(ratio / (w / h)));};
    return distance(current) < distance(best) ? current : best;
  });
}

function payload(base, photos, input, resolution) {
  if (!Array.isArray(photos) || photos.length < 2 || photos.length > 6) throw Error("Gift template requires a room photo and one to five gift photos");
  if (!["480p", "720p", "1080p"].includes(resolution)) throw Error("Unsupported gift resolution");
  return {
    prompt: prompt(input, photos.length - 1), image_urls: [...photos, characterUrl(base, input)],
    duration: 15, resolution, aspect_ratio: aspectRatio(input.room_dimensions), generate_audio: true,
  };
}

module.exports = { SLUG, MODEL, options, prompt, characterUrl, row, payload, aspectRatio };
