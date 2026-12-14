const numeric = "{id,num,code,amount,quantity,price,discount,balance,money}";
const audit = "{created,updated,deleted}*at";
const numberTypes = ["integer", "number"];
const dates = (pattern, label) => [
  [pattern, "@date('yyyy-MM-dd')", "字符串" + label],
  [pattern, "@date('yyyyMMdd')", "数字型" + label, numberTypes],
];

// Keep the display order and the sampler's first-match priority identical.
export const builtins = [
  ["{avatar,icon}", "@image('100x100')", "头像、icon"],
  ["{image,img,photo,pic}", "@image('400x400')", "图片"],
  ["*url", "@url('http')", "URL"],
  ["{nickname,user_name,name}", "@cname", "用户名、昵称"],
  ["{title,name}", "@ctitle", "标题、名称"],
  [numeric, "@natural(1,100)", "常见数字型", ["string", ...numberTypes]],
  ["*{phone,mobile,tel}", "@phone", "手机号", ["string", ...numberTypes]],
  ...dates("*date", "日期"),
  ...[audit, "*time"].map((pattern) => [
    pattern,
    "@datetime('yyyy-MM-dd HH:mm:ss')",
    "字符串时间",
  ]),
  ...numberTypes.flatMap((type) =>
    [audit, "*time"].map((pattern) => [
      pattern,
      "@datetime('T')",
      "时间戳",
      [type],
    ]),
  ),
  ["*mail*", "@email('gmail.com')", "邮箱"],
  ["*province*", "@province", "省份"],
  ["*city*", "@city", "城市"],
  ["*address", "@address", "地址"],
  ["*district", "@county", "区"],
  ["*ip", "@ip", "IP地址"],
  ...dates("birthday", "出生日期"),
  ["{gender,sex}", '@pick(["男","女"])', "中文性别"],
  ["description", "@cparagraph", "中文描述"],
  ["*", "@natural(1,100)", "通用数字类型", numberTypes],
].flatMap(([pattern, mock, description, types = ["string"]]) =>
  types.map((type) => ({ pattern, mock, description, type, ignoreCase: true })),
);

export const mockSuggestions = [
  ["@telephone()", "生成一个 11 位手机号码"],
  ["@natural(1,100)", "生成 1 到 100 之间的自然数"],
  ["@integer(1,100)", "生成指定范围内的整数"],
  ["@float(1,10,2,5)", "生成整数部分为 1 到 10、小数部分为 2 到 5 位的浮点数"],
  ["@boolean()", "随机返回 true 或 false"],
  ["@string(8)", "生成指定长度的随机字符串"],
  ["@word(6)", "生成指定长度的英文单词"],
  ["@name()", "生成英文姓名"],
  ["@guid()", "生成全局唯一标识符"],
  ["@uuid()", "生成 UUID"],
  ["@email()", "生成示例邮箱地址"],
  ["@url()", "生成 HTTPS 示例网址"],
  ["@date()", "生成日期"],
  ["@datetime()", "生成 ISO 日期时间"],
  ...builtins.map(({ mock, description }) => [mock, description]),
]
  .filter(([key], i, all) => all.findIndex((row) => row[0] === key) === i)
  .map(([key, description]) => ({ key, description }));
