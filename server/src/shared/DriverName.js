export const aliases = [
  'راننده','شتاب','صاعقه','تندر','یوز','شاهین','طوفان','شهاب','رعد','پلنگ','سایه','آذرخش','اژدها','نیترو',
  'Falcon','Drift','Racer','Viper','Turbo','Ghost','Storm','Comet','Blaze','Rocket','Phoenix','Tiger','Neon','Apex'
];

export function driverName(input) {
  if (typeof input !== 'string' || input.length > 32) return '';
  const value = input.trim().replace(/[۰-۹٠-٩]/g, d => String(d.charCodeAt(0) & 15));
  const match = /^([^0-9 ]+) ?([0-9]{3,6})$/.exec(value);
  if (!match) return '';
  const alias = aliases.find(a => a.toLowerCase() === match[1].toLowerCase());
  return alias ? alias + ' ' + match[2] : '';
}
