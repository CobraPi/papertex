// src/utils/sourceMapHighlight.ts
import type { SourceMapRect } from '../types/sourceMap';

/** Top of the topmost highlighted line, measured from the top of its page. */
export function sourceMapHighlightTop(rects: SourceMapRect[]): number | null {
	if (rects.length === 0) return null;
	return Math.min(...rects.map((rect) => rect.y));
}
