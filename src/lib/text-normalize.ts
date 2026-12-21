/**
 * Folds special Latin characters that Unicode NFD decomposition does not split into ASCII
 * (e.g. ø -> o, ł -> l, ß -> ss, æ -> ae, œ -> oe, đ/ð -> d, þ -> th).
 */
export const foldSpecialLatin = (str: string): string => {
  if (!str) return "";
  return str
    .replace(/ø/g, "o")
    .replace(/Ø/g, "O")
    .replace(/ł/g, "l")
    .replace(/Ł/g, "L")
    .replace(/ß/g, "ss")
    .replace(/ẞ/g, "Ss")
    .replace(/æ/g, "ae")
    .replace(/Æ/g, "Ae")
    .replace(/œ/g, "oe")
    .replace(/Œ/g, "Oe")
    .replace(/[đð]/g, "d")
    .replace(/[ĐÐ]/g, "D")
    .replace(/þ/g, "th")
    .replace(/Þ/g, "Th")
    .replace(/ı/g, "i")
    .replace(/İ/g, "I")
    .replace(/ħ/g, "h")
    .replace(/Ħ/g, "H")
    .replace(/ŧ/g, "t")
    .replace(/Ŧ/g, "T")
    .replace(/ŀ/g, "l")
    .replace(/Ŀ/g, "L");
};

export const normalizeForSearch = (str: string | null | undefined): string => {
  if (!str) return "";
  return foldSpecialLatin(str)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
};
