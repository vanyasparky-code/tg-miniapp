const SLUG = "gift_under_tree";
const MODEL = "meta/muse-video-2.0/reference-to-video";
const RESOLUTION = "720p";
const PRICE_TOKENS = 114;
const ASSETS = "/assets/templates/gift-under-tree";

function options(input = {}) {
  return {
    character: input.character === "santa" ? "santa" : "ded_moroz",
    camera: input.camera === "handheld" ? "handheld" : "static",
  };
}

function prompt(input, giftCount = 1) {
  const {character, camera} = options(input);
  const characterTag = `@Image${giftCount + 2}`;
  const gifts = Array.from({length: giftCount}, (_, i) => `@Image${i + 2}`).join(", ");
  const visitor = character === "santa" ? "Santa Claus" : "Ded Moroz";
  const belongings = character === "santa" ? "red sack" : "red sack and silver staff";
  const action = giftCount === 1
    ? "He carefully takes the gift from @Image2 out of his sack and gently places it directly under the tree in one continuous natural movement."
    : `He carefully takes the ${giftCount} gifts from ${gifts} out of his sack one at a time in this order, placing each directly under the tree before reaching for the next. He stays crouched beside the tree and works briskly in one continuous natural movement.`;
  const approach = character === "santa"
    ? "He quietly approaches the tree and sets his sack beside him."
    : "He quietly approaches the tree and rests his staff beside him against a stable surface.";
  const finish = character === "santa" ? "He retrieves his sack" : "He retrieves his staff and sack";
  const remaining = giftCount === 1 ? "The gift remains motionless under the tree." : "All delivered gifts remain motionless under the tree.";
  const references = `Preserve the exact character appearance from ${characterTag}, including the original clothing and accessories. The ${giftCount === 1 ? "gift reference is" : "gift references are"} ${gifts}; reproduce the actual packaging, shape, colors and logos, not their reference backgrounds.`;

  if (camera === "handheld") return `15-second unbroken handheld iPhone home recording. One continuous shot, no cuts.

Open directly on @Image1. Preserve the original room, lighting, Christmas tree, furniture and foreground framing.
A person secretly films from the original viewpoint, remaining hidden and standing in the same physical spot throughout the recording.

CAMERA BEHAVIOR - SECRET HANDHELD CAMERA:
Authentic handheld iPhone smartphone footage with subtle irregular wrist movements, small breathing-induced sway, slight accidental roll and natural settling pauses. The phone is held by a real person, not mounted on a tripod or gimbal.
As ${visitor} appears, the operator makes a small instinctive framing correction and briefly holds still.
While he removes the gift, the operator performs a short digital pinch zoom from 1x to approximately 1.15x, with a tiny natural overshoot and correction. Hold this framing while the gift is placed.
As ${visitor} prepares to disappear, gently pinch back to 1x and hold the original wide composition.
Each zoom is a separate manual gesture, with smooth visible intermediate frames. No continuous zooming. Keep the foreground doorway, room landmarks, tree and character visible throughout. The camera operator never walks forward or enters the room.

ACTION:
${visitor} from ${characterTag} gradually materializes beside the Christmas tree in a subtle shimmer of golden particles, carrying his ${belongings}.
He remains turned sideways toward the tree, completely unaware that anyone is watching. His attention stays on his sack, the gift and the floor.
${approach} ${action}
${finish}, then gradually disappears in golden particles while still facing the tree.
The gift does NOT disappear with him. The camera returns to its original framing. ${remaining}

${references}
Natural smartphone exposure, realistic shadows, ordinary smartphone depth of field, quiet room ambience and soft footsteps.
No eye contact, posing, gift presentation, walking camera, cinematic tracking, extreme shaking, sudden zooms, jump cuts, time skips, speech or music.`;

  return `15 seconds, one continuous shot, no cuts. Photorealistic home recording.

CAMERA LOCK - STATIC CAMERA:
Open directly on @Image1. A fixed surveillance-style camera records the entire scene from the exact original viewpoint. Camera position, angle, focal length, framing and perspective remain unchanged throughout all 15 seconds.
All stationary objects retain their original screen positions. No zoom, pan, tilt, camera shake or reframing.

ACTION:
${visitor} from ${characterTag} gradually materializes beside the Christmas tree in a subtle shimmer of golden particles, carrying his ${belongings}.
Unaware that anyone is watching, ${approach.charAt(0).toLowerCase() + approach.slice(1)} ${action}
His attention remains on the tree, sack and gift. He never looks toward the camera, poses or displays the gift.
${finish}, then gradually disappears in golden particles. The gift does NOT disappear with him. ${remaining}
Hold the original room composition until the recording ends.

${references} Preserve the exact furniture, decorations, room geometry and existing lighting.
Realistic human movement, natural shadows, soft footsteps, fabric rustling and quiet room ambience.
No jump cuts, skipped actions, disappearing props, camera movement, eye contact, dialogue, music or watermarks.`;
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
    available_resolutions: [RESOLUTION], photo_model: "none",
    video_model: "muse_reference", aspect_ratio: "auto", duration: 15, resolution: RESOLUTION,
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

function payload(base, photos, input) {
  if (!Array.isArray(photos) || photos.length < 2 || photos.length > 6) throw Error("Gift template requires a room photo and one to five gift photos");
  return {
    prompt: prompt(input, photos.length - 1), image_urls: [...photos, characterUrl(base, input)],
    duration: 15, resolution: RESOLUTION, aspect_ratio: aspectRatio(input.room_dimensions),
  };
}

module.exports = { SLUG, MODEL, RESOLUTION, PRICE_TOKENS, options, prompt, characterUrl, row, payload, aspectRatio };
