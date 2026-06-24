export const FARUMA_FONT_FAMILY = "Faruma";

const THAANA_PATTERN = /[\u0780-\u07bf]/;

export function containsThaana(value?: string | null) {
  return THAANA_PATTERN.test(value ?? "");
}

export function divehiTextStyle(value?: string | null) {
  if (!containsThaana(value)) return null;

  return {
    fontFamily: FARUMA_FONT_FAMILY,
    textAlign: "right" as const,
    writingDirection: "rtl" as const,
  };
}
