const namePrefix = /^(?:姓名|真实姓名|实名|(?:real\s+)?name)(?:\s*[:：]\s*|\s+)/iu;
const profileLabel = /学号|工号|身份证号?|证件号码?|手机号?|联系电话|电话|电子邮件|邮箱|学校|学院|院系|专业|班级|性别|生日|地址|\bstudent\s*(?:id|number|no\.?)|\b(?:email|phone|address|school|department)\b/iu;
const identityField = new RegExp(`(?:${profileLabel.source})\\s*(?=[:：=#\\p{Nd}])`, 'iu');
const profileText = /大学|中学|\b(?:university|college)\b|\s(?:男|女)$/iu;
const annotation = /[\r\n\t|｜,，;；/／(（[【]/u;
const trailingId = /(?:\s+|[:：#])(?:[a-z]{1,4})?\p{Nd}[\p{Nd} -]*$|(?<=\p{Script=Han})\p{Nd}+$/iu;
const personName = /^\p{L}(?:[\p{L}\p{M} .'’·・-]*[\p{L}\p{M}])?\.?$/u;
const teamAlias = /^[\p{L}\p{M}\p{Nd}_ .'’·・-]+$/u;

export const missingName = '未提供姓名';

export function nameOnly(value) {
  if (typeof value !== 'string') return null;
  const name = value.trim().replace(namePrefix, '')
    .split(identityField, 1)[0].split(annotation, 1)[0]
    .replace(trailingId, '').trim().replace(/ +/g, ' ');
  return personName.test(name) && !profileLabel.test(name) && !profileText.test(name) ? name : null;
}

export function fallbackName(value, id) {
  if (typeof value !== 'string') return missingName;
  const alias = value.trim();
  if (alias === id || !teamAlias.test(alias) || !/\p{L}/u.test(alias) || /\p{Nd}{4}/u.test(alias) ||
    profileLabel.test(alias) || profileText.test(alias)) {
    return missingName;
  }
  return alias;
}
