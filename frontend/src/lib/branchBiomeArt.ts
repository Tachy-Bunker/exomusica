import { BIOME_SECTOR, BRANCH_BIOMES, biomeAngle } from "./branchBiomes";
import type { Point } from "./branchTreeLayout";

/** Paint in screen space while the shared region seams follow the projected root. */
export function paintBranchBiomes(ctx: CanvasRenderingContext2D, width: number, height: number, root: Point, focus: number | null) {
  const radius = Math.max(100, Math.hypot(width + Math.abs(root.x), height + Math.abs(root.y)));
  const point = (angle: number, r: number) => [root.x + Math.cos(angle) * r, root.y + Math.sin(angle) * r] as const;
  const joint = (index: number, r: number) => biomeAngle(index) - BIOME_SECTOR / 2 + Math.sin(r / 94 + index) * .14 * Math.min(1, r / 95);
  const ray = (index: number, reverse = false) => Array.from({ length: 28 }, (_, i) => {
    const r = radius * (reverse ? 27 - i : i) / 27;
    return point(joint(index, r), r);
  });
  const route = (points: (readonly [number, number])[]) => {
    ctx.beginPath();
    points.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
  };
  const texture = (index: number, color: string, strong: boolean) => {
    const mag = strong ? 1 : .53;
    const source = strong ? { x: width * .51, y: height * .48 } : root;
    const tint = ctx.createRadialGradient(source.x, source.y, 0, source.x, source.y, Math.max(width, height));
    tint.addColorStop(0, color + (strong ? "36" : "22"));
    tint.addColorStop(1, color + "06");
    ctx.fillStyle = tint;
    ctx.fillRect(0, 0, width, height);
    ctx.strokeStyle = color + (strong ? "26" : "20");
    ctx.lineWidth = .65;
    ctx.globalAlpha = mag;
    if (index === 1 || index === 2 || index === 5) {
      for (let i = 0; i < 75; i++) {
        const x = ((i * 197 + 31) % 909) / 909 * width;
        const y = ((i * 113 + 79) % 509) / 509 * height;
        const s = 4 + (i * 7) % 16;
        if (index === 2) route([[x - s, y], [x, y - s * .54], [x + s, y + 3], [x + 3, y + s * .53], [x - s, y]]);
        else if (index === 5) { ctx.beginPath(); ctx.arc(x, y, 1 + i % 4, 0, Math.PI * 2); }
        else route([[x - s, y], [x, y], [x + 7, y - 6], [x + s, y - 6]]);
        ctx.stroke();
      }
    } else {
      const sine = index === 4 || index === 6;
      for (let i = 0; i < 21; i++) {
        route(Array.from({ length: 66 }, (_, j) => {
          const t = j / 65;
          if (sine) return [t * width, height * (i / 20) + Math.sin(t * (index === 4 ? 25 : 11) + i * .17) * (12 + i * .8)] as const;
          const a = t * Math.PI * 2, r = (18 + i * width * .045) + Math.sin(a * (index === 0 ? 6 : 3) + i * .2) * 7;
          return [source.x + Math.cos(a) * r * 1.3, source.y + Math.sin(a) * r * .78] as const;
        }));
        ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;
  };

  if (focus !== null && BRANCH_BIOMES[focus]) {
    texture(focus, BRANCH_BIOMES[focus].color, true);
    return;
  }
  BRANCH_BIOMES.forEach(({ color }, index) => {
    const end = index + 1;
    const edge = Array.from({ length: 10 }, (_, i) => point(joint(index, radius) + (joint(end, radius) - joint(index, radius)) * i / 9, radius));
    ctx.save();
    route([...ray(index), ...edge, ...ray(end, true)]);
    ctx.closePath();
    ctx.clip();
    texture(index, color, false);
    ctx.restore();
  });
}
