/**
 * Deterministic, pre-LLM checks for requests that are unambiguously impossible.
 *
 * The LLM sometimes silently renders a plausible-looking but wrong diagram
 * (e.g. a circle "inscribed" in a non-square rectangle). Catching these before
 * the model call both avoids the wrong diagram and saves a request.
 */

export interface PreflightResult {
  clarifications: string[];
}

function extractPair(text: string): { first: number; second: number } | null {
  const korean = text.match(
    /가로\s*(\d+(?:\.\d+)?)\s*(?:,|이고|이고,|×|x)?\s*세로\s*(\d+(?:\.\d+)?)/
  );
  if (korean) {
    return { first: Number(korean[1]), second: Number(korean[2]) };
  }
  const cross = text.match(
    /(\d+(?:\.\d+)?)\s*(?:×|x|\*)\s*(\d+(?:\.\d+)?)/
  );
  if (cross) {
    return { first: Number(cross[1]), second: Number(cross[2]) };
  }
  const widthHeight = text.match(
    /(?:width|가로)\s*[:=]?\s*(\d+(?:\.\d+)?)[^\d]+(?:height|세로)\s*[:=]?\s*(\d+(?:\.\d+)?)/i
  );
  if (widthHeight) {
    return { first: Number(widthHeight[1]), second: Number(widthHeight[2]) };
  }
  return null;
}

/**
 * A circle can only be inscribed in a rectangle when the rectangle is a square:
 * all four sides must be tangent to the same circle.
 */
/**
 * Is the circle the inscribed shape (inside the rectangle), rather than the
 * rectangle being inscribed in the circle? Only the former can be impossible.
 */
function isCircleInsideRectangle(text: string): boolean {
  if (/내접/.test(text)) {
    // Korean word order disambiguates:
    //   "직사각형 안에 원을 내접"   → circle inside rectangle (invalid)
    //   "원에 내접하는 직사각형"     → rectangle inside circle (always valid)
    const rectangleIndex = text.search(/(?:직사각형|장방형)/);
    const circleIndex = text.search(/원/);
    if (rectangleIndex < 0 || circleIndex < 0) return false;
    return rectangleIndex < circleIndex;
  }

  // English: "circle inscribed in a rectangle" / "rectangle with an inscribed
  // circle" put the circle as the inner shape.
  if (
    /circle[^.]{0,60}inscribed[^.]{0,40}(?:in|inside|into)[^.]{0,30}(?:rectangle|rect\b)/i.test(
      text
    )
  ) {
    return true;
  }
  return /(?:rectangle|rect\b)[^.]{0,60}(?:with|containing|having)[^.]{0,30}inscribed[^.]{0,15}circle/i.test(
    text
  );
}

function isCircleInscribedInNonSquareRectangle(text: string): boolean {
  if (!/(?:내접|inscribed)/i.test(text)) return false;
  if (!/(?:직사각형|장방형|rectangle|rect\b)/i.test(text)) return false;
  if (!/(?:원|circle)/i.test(text)) return false;
  if (!isCircleInsideRectangle(text)) return false;

  const pair = extractPair(text);
  // Without dimensions we cannot prove impossibility; still worth asking
  // because a circle inscribed in a rectangle requires a square.
  if (!pair) return true;
  return Math.abs(pair.first - pair.second) > 1e-9;
}

export function preflightPrompt(prompt: string): PreflightResult {
  const text = prompt.replace(/\s+/g, ' ').trim();
  const clarifications: string[] = [];

  if (isCircleInscribedInNonSquareRectangle(text)) {
    clarifications.push(
      '원은 정사각형이 아닌 직사각형에 내접할 수 없습니다. 직사각형을 정사각형으로 바꿀까요, 아니면 원을 직사각형 안에 자유롭게(가장 크게) 배치할까요?'
    );
  }

  return { clarifications };
}
