// The glyph is the writing answer, never the spoken model. The six base
// tones share an onset and vowel; the words differ only in lexical tone.
export const vietnameseBaseToneWords = {
 a: "ma", à: "mà", á: "má", ả: "mả", ã: "mã", ạ: "mạ",
} as const;

export const vietnameseLayeredToneWords = {
 ắ: "bắt", ằ: "bằng", ẳ: "hẳn", ẵ: "sẵn", ặ: "mặt",
 ấ: "mất", ầ: "cần", ẩ: "bẩn", ẫ: "vẫn", ậ: "thật",
 ế: "ghế", ề: "về", ể: "kể", ễ: "dễ", ệ: "lệ",
 ố: "phố", ồ: "hồ", ổ: "ổ bánh", ỗ: "chỗ", ộ: "hộ",
 ớ: "nhớ", ờ: "chờ", ở: "chỗ ở", ỡ: "mỡ", ợ: "vợ",
 ứ: "cứ", ừ: "từ", ử: "thử", ữ: "giữ", ự: "sự việc",
} as const;

export function vietnameseToneWord(form: string) {
 return (vietnameseBaseToneWords as Readonly<Record<string, string>>)[form] || (vietnameseLayeredToneWords as Readonly<Record<string, string>>)[form];
}
