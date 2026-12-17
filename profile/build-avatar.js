// build-avatar.js
// Turns a portrait photo into a 40x40 colour grid (JSON + PNG preview + SVG).

const sharp = require("sharp");
const fs = require("fs");
const path = require("path");

// Input/output paths are constants at the top so they are easy to change later
// without hunting through the code.
const INPUT = process.argv[2] || "/mnt/user-data/uploads/52960__2_.jpg";
const OUT_DIR = process.argv[3] || "/mnt/user-data/outputs/profile";
const GRID = 40; // 40x40 cells, as requested.

// sharp cannot detect faces, so the crop box is fixed. It was picked by looking
// at this photo (864x617): the head spans roughly y=60..365 and is centred
// near x=440. A square box keeps the grid undistorted (a non-square crop would
// squash the face when resized to 40x40).
const CROP = { left: 260, top: 30, width: 360, height: 360 };

async function main() {
  // mkdir recursive so the script works on a fresh checkout where the output
  // folder does not exist yet.
  fs.mkdirSync(OUT_DIR, { recursive: true });

  // Copy the original into the repo folder so the build never depends on the
  // original file location (F:\52960.jpg) staying put.
  fs.copyFileSync(INPUT, path.join(OUT_DIR, "avatar.jpg"));

  // Crop, then normalise(): stretches contrast so the face separates from the
  // mid-gray background; at 40x40 low contrast turns into mush.
  // 'area' kernel averages source pixels per cell, which gives cleaner colours
  // than nearest-neighbour sampling (that would pick one noisy pixel per cell).
  const { data, info } = await sharp(INPUT)
    .extract(CROP)
    .normalise()
    .resize(GRID, GRID, { kernel: "cubic", fit: "fill" })
    .removeAlpha()
    .raw() // raw RGB bytes so we can read each cell's colour directly
    .toBuffer({ resolveWithObject: true });

  // Convert raw bytes -> rows of "#rrggbb" strings. Hex strings are easy to
  // consume from React/CSS and diff nicely in git.
  const grid = [];
  for (let y = 0; y < info.height; y++) {
    const row = [];
    for (let x = 0; x < info.width; x++) {
      const i = (y * info.width + x) * info.channels;
      const hex = [data[i], data[i + 1], data[i + 2]]
        .map((v) => v.toString(16).padStart(2, "0"))
        .join("");
      row.push("#" + hex);
    }
    grid.push(row);
  }
  fs.writeFileSync(path.join(OUT_DIR, "avatar-grid.json"), JSON.stringify(grid));

  // Real 40x40 PNG: the actual pixel-art asset.
  await sharp(data, { raw: { width: GRID, height: GRID, channels: 3 } })
    .png()
    .toFile(path.join(OUT_DIR, "avatar-40.png"));

  // Enlarged preview using nearest-neighbour so each cell stays a crisp
  // square instead of being blurred by smooth interpolation.
  await sharp(data, { raw: { width: GRID, height: GRID, channels: 3 } })
    .resize(800, 800, { kernel: "nearest" })
    .png()
    .toFile(path.join(OUT_DIR, "avatar-preview.png"));

  // SVG version: scales to any size without blur and can be dropped straight
  // into a page. shape-rendering="crispEdges" prevents hairline seams between
  // adjacent rects.
  const rects = grid
    .flatMap((row, y) =>
      row.map((c, x) => `<rect x="${x}" y="${y}" width="1" height="1" fill="${c}"/>`)
    )
    .join("");
  fs.writeFileSync(
    path.join(OUT_DIR, "avatar-grid.svg"),
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${GRID} ${GRID}" shape-rendering="crispEdges">${rects}</svg>`
  );

  console.log("Done:", fs.readdirSync(OUT_DIR));
}

main().catch((err) => {
  // Non-zero exit code so a CI/build step notices the failure.
  console.error(err);
  process.exit(1);
});
