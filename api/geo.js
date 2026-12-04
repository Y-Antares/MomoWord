const cnRegions = {
  AH: "安徽", BJ: "北京", CQ: "重庆", FJ: "福建", GD: "广东",
  GS: "甘肃", GX: "广西", GZ: "贵州", HA: "河南", HB: "湖北",
  HE: "河北", HI: "海南", HK: "香港", HL: "黑龙江", HN: "湖南",
  JL: "吉林", JS: "江苏", JX: "江西", LN: "辽宁", MO: "澳门",
  NM: "内蒙古", NX: "宁夏", QH: "青海", SC: "四川", SD: "山东",
  SH: "上海", SN: "陕西", SX: "山西", TJ: "天津", TW: "台湾",
  XJ: "新疆", XZ: "西藏", YN: "云南", ZJ: "浙江",
};

const countryNames = new Intl.DisplayNames(["zh-CN"], { type: "region" });

export default function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Cache-Control", "private, no-store");

  const headers = req.headers;
  const countryCode = headers["x-vercel-ip-country"] || null;
  const regionCode = headers["x-vercel-ip-country-region"] || null;
  const rawCity = headers["x-vercel-ip-city"];
  const country = countryCode && /^[A-Z]{2}$/.test(countryCode)
    ? countryNames.of(countryCode)
    : null;

  return res.status(200).json({
    ip: headers["x-real-ip"] || null,
    country_code: countryCode,
    country,
    nation: country, // 兼容原腾讯地图小组件的字段名
    region: countryCode === "CN" ? cnRegions[regionCode] || regionCode : regionCode,
    city: rawCity ? decodeURIComponent(rawCity) : null,
    latitude: headers["x-vercel-ip-latitude"] || null,
    longitude: headers["x-vercel-ip-longitude"] || null,
  });
}