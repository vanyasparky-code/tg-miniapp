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
  const identity = character === "santa"
    ? "Santa Claus in the same red suit, hat, glasses, white beard and boots, carrying his red sack."
    : "Ded Moroz in the same embroidered long red coat, hat, white beard, boots and mittens, carrying his red sack and silver staff.";
  const cameraInstruction = camera === "handheld"
    ? "SECRET HANDHELD CAMERA: authentic handheld iPhone home footage from the viewpoint in @Image1. Gentle irregular wrist sway, small imperfect framing corrections, mostly holding still. As the character reaches the tree, the operator makes a brief natural pinch zoom from 1x to about 1.15x, holds, then gradually pinches back to 1x as he finishes. Show the entire zoom movement in real time, with every intermediate frame visible, no sudden crop or lens switch. Keep the tree, character and gifts visible together. The phone stays at the same physical spot throughout; no cut, abrupt reframing or automatic tracking."
    : "STATIC CAMERA: locked-off wide shot from the exact position and framing of @Image1. The camera, focal length, crop and focus stay fixed throughout; background landmarks remain in the same screen positions.";
  const delivery = giftCount === 1
    ? "He visibly draws the gift @Image2 from the sack and lowers it directly onto the floor under the tree in one fluid motion, without stopping to display it."
    : `He crouches and takes the ${giftCount} gifts (${gifts}) out of the sack one at a time in this order, placing each on the floor before reaching for the next. Stay in the same crouched position and work briskly; every gift remains visible and stationary once released.`;
  const staff = character === "ded_moroz"
    ? "He gently leans the staff beside the sack before handling the gifts, and retrieves both before leaving."
    : "He sets his sack beside him and takes it back before leaving.";
  return `15 seconds, one continuous shot, no cuts. Photorealistic quiet home recording with natural movement and real-time continuity.

Open directly on @Image1: the actual empty room with its Christmas tree, furniture, existing gifts, lighting and original viewpoint. This is the location for the entire clip. ${characterTag} defines the one visiting character: ${identity} The gift reference${giftCount === 1 ? " is" : "s are"} ${gifts}; reproduce the actual packaging, shape, colors and logos, not the backgrounds of those photos.

${cameraInstruction}

A gentle local shimmer of golden particles gradually reveals the character and his belongings in a clear floor space near the tree, while the room remains visible. He quietly takes a few short steps toward the tree and settles beside it. ${staff} ${delivery} The delivery occupies most of the recording. His hands, feet, sack, gifts and staff continue moving from their previous positions, with no sudden pose changes, missing objects or skipped movement. Once all gifts are placed, he rises, gathers his belongings and slowly dissolves in a small localized shimmer. Hold the same room and the delivered gifts on the floor during the last moment; the gift does NOT disappear with him.

Realistic soft room lighting and shadows, natural scale, stable product packaging and continuous floor contact. Keep one viewpoint and one uninterrupted action from the first to the last frame. No jump cuts, time skips, cutaways, insert shots, changes of angle, full-screen flashes or fades. Quiet room ambience, soft footsteps and fabric rustling; no speech or music. No added text or watermark.`;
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
