export interface FramePoint { x: number; y: number }
export interface CoverFrame { zoom: number; angle: number; offset: FramePoint }
export const INITIAL_FRAME: CoverFrame = {zoom: 1, angle: 0, offset: {x: 0, y: 0}};

export function frameGeometry(width: number, height: number, frame: CoverFrame) {
  const radians = frame.angle * Math.PI / 180;
  const cos = Math.cos(radians);
  const sin = Math.sin(radians);
  // Project the four frame corners onto the unrotated image axes.
  const extentX = width * Math.abs(cos) + height * Math.abs(sin);
  const extentY = width * Math.abs(sin) + height * Math.abs(cos);
  const scale = frame.zoom * Math.max(extentX / width, extentY / height);
  return {radians, cos, sin, scale, limitX: (width * scale - extentX) / 2, limitY: (height * scale - extentY) / 2};
}

// Keep the image point at 'from' under 'to', within the crop bounds.
// Screen coordinates are relative to the center of the frame, in image pixels.
export function adjustFrame(width: number, height: number, previous: CoverFrame, zoom: number, angle: number,
                            from: FramePoint = {x: 0, y: 0}, to: FramePoint = from): CoverFrame {
  const next = {zoom: Math.min(2.5, Math.max(1, zoom)), angle: Math.min(15, Math.max(-15, angle)), offset: previous.offset};
  const before = frameGeometry(width, height, previous);
  const after = frameGeometry(width, height, next);
  const ratio = after.scale / before.scale;
  const x = to.x * after.cos + to.y * after.sin
    - ratio * (from.x * before.cos + from.y * before.sin - previous.offset.x);
  const y = -to.x * after.sin + to.y * after.cos
    - ratio * (-from.x * before.sin + from.y * before.cos - previous.offset.y);
  next.offset = {
    x: Math.max(-after.limitX, Math.min(after.limitX, x)),
    y: Math.max(-after.limitY, Math.min(after.limitY, y)),
  };
  return next;
}

export function paintCover(canvas: HTMLCanvasElement, image: HTMLImageElement, frame: CoverFrame): void {
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Canvas unavailable');
  const w = image.naturalWidth;
  const h = image.naturalHeight;
  const {radians, scale} = frameGeometry(w, h, frame);
  context.setTransform(canvas.width / w, 0, 0, canvas.height / h, canvas.width / 2, canvas.height / 2);
  context.rotate(radians);
  context.translate(frame.offset.x, frame.offset.y);
  context.scale(scale, scale);
  context.imageSmoothingQuality = 'high';
  context.drawImage(image, -w / 2, -h / 2);
}
