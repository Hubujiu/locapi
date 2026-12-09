import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
let provider,
  providerLoadMs = 0;
export const fakerProviderLoadMs = () => providerLoadMs;
// Explicit no-argument catalogue: user input never selects a module or property path.
const catalogue = {
  $randomFirstName: ["person", "firstName"],
  $randomLastName: ["person", "lastName"],
  $randomFullName: ["person", "fullName"],
  $randomNamePrefix: ["person", "prefix"],
  $randomNameSuffix: ["person", "suffix"],
  $randomJobArea: ["person", "jobArea"],
  $randomJobDescriptor: ["person", "jobDescriptor"],
  $randomJobTitle: ["person", "jobTitle"],
  $randomJobType: ["person", "jobType"],
  $randomCity: ["location", "city"],
  $randomStreetName: ["location", "street"],
  $randomStreetAddress: ["location", "streetAddress"],
  $randomCountry: ["location", "country"],
  $randomCountryCode: ["location", "countryCode"],
  $randomLatitude: ["location", "latitude"],
  $randomLongitude: ["location", "longitude"],
  $randomEmail: ["internet", "email"],
  $randomUserName: ["internet", "username"],
  $randomDomainName: ["internet", "domainName"],
  $randomDomainSuffix: ["internet", "domainSuffix"],
  $randomDomainWord: ["internet", "domainWord"],
  $randomUserAgent: ["internet", "userAgent"],
  $randomBankAccount: ["finance", "accountNumber", { length: 8 }],
  $randomBankAccountName: ["finance", "accountName"],
  $randomBankAccountBic: ["finance", "bic"],
  $randomBankAccountIban: ["finance", "iban"],
  $randomTransactionType: ["finance", "transactionType"],
  $randomCurrencyCode: ["finance", "currencyCode"],
  $randomCurrencyName: ["finance", "currencyName"],
  $randomCurrencySymbol: ["finance", "currencySymbol"],
  $randomBitcoin: ["finance", "bitcoinAddress"],
  $randomCompanyName: ["company", "name"],
  $randomBs: ["company", "buzzPhrase"],
  $randomBsAdjective: ["company", "buzzAdjective"],
  $randomBsBuzz: ["company", "buzzVerb"],
  $randomBsNoun: ["company", "buzzNoun"],
  $randomCatchPhrase: ["company", "catchPhrase"],
  $randomCatchPhraseAdjective: ["company", "catchPhraseAdjective"],
  $randomCatchPhraseDescriptor: ["company", "catchPhraseDescriptor"],
  $randomCatchPhraseNoun: ["company", "catchPhraseNoun"],
  $randomDatabaseColumn: ["database", "column"],
  $randomDatabaseType: ["database", "type"],
  $randomDatabaseCollation: ["database", "collation"],
  $randomDatabaseEngine: ["database", "engine"],
  $randomDateFuture: ["date", "future"],
  $randomDatePast: ["date", "past"],
  $randomDateRecent: ["date", "recent"],
  $randomWeekday: ["date", "weekday"],
  $randomMonth: ["date", "month"],
  $randomProductName: ["commerce", "productName"],
  $randomPrice: ["commerce", "price"],
  $randomProductAdjective: ["commerce", "productAdjective"],
  $randomProductMaterial: ["commerce", "productMaterial"],
  $randomProduct: ["commerce", "product"],
  $randomDepartment: ["commerce", "department"],
  $randomWord: ["lorem", "word"],
  $randomWords: ["lorem", "words"],
  $randomSentence: ["lorem", "sentence"],
  $randomSentences: ["lorem", "sentences"],
  $randomParagraph: ["lorem", "paragraph"],
  $randomParagraphs: ["lorem", "paragraphs"],
  $randomText: ["lorem", "text"],
  $randomSlug: ["lorem", "slug"],
  $randomLines: ["lorem", "lines"],
  $randomFileName: ["system", "fileName"],
  $randomFileType: ["system", "fileType"],
  $randomFileExt: ["system", "fileExt"],
  $randomMimeType: ["system", "mimeType"],
  $randomDirectoryPath: ["system", "directoryPath"],
  $randomFilePath: ["system", "filePath"],
  $randomCommonFileName: ["system", "commonFileName"],
  $randomCommonFileType: ["system", "commonFileType"],
  $randomCommonFileExt: ["system", "commonFileExt"],
};
// Documented Apipost spelling, limited to already reviewed no-argument paths.
for (const [group, method, options] of Object.values(catalogue)) {
  if (options !== undefined) continue;
  const category = group[0].toUpperCase() + group.slice(1);
  catalogue["$fakerjs." + category + "." + method] = [group, method];
}
catalogue["$fakerjs.Internet.displayName"] = ["internet", "displayName"];
catalogue["$fakerjs.Internet.password"] = ["internet", "password"];
const formGenerators = {
  airline: "aircraftType flightNumber recordLocator seat",
  animal:
    "bear bird cat cetacean cow crocodilia dog fish horse insect lion rabbit snake type",
  book: "title author genre publisher format series",
  color:
    "human rgb hsl lch cmyk colorByCSSColorSpace cssSupportedFunction cssSupportedSpace space",
  food: "dish description ingredient fruit vegetable meat spice ethnicCategory adjective",
  git: "branch commitMessage commitSha commitDate commitEntry",
  hacker: "abbreviation adjective noun verb ingverb phrase",
  image: "url avatar avatarGitHub urlPicsumPhotos",
  music: "artist genre songName album",
  number: "int float binary octal hex",
  phone: "number imei",
  string:
    "alpha alphanumeric binary hexadecimal numeric octal sample symbol uuid nanoid",
  vehicle: "vehicle manufacturer model type fuel vin color bicycle vrm",
  word: "adjective adverb conjunction interjection noun preposition verb words sample",
};
for (const [group, methods] of Object.entries(formGenerators)) {
  const category = group[0].toUpperCase() + group.slice(1);
  for (const method of methods.split(" "))
    catalogue[`$fakerjs.${category}.${method}`] = [group, method];
}
for (const method of ["hsl", "lch", "cmyk", "colorByCSSColorSpace"])
  catalogue[`$fakerjs.Color.${method}`] = ["color", method, { format: "css" }];
for (const [name, method, field] of [
  ["airlineName", "airline", "name"],
  ["airlineIataCode", "airline", "iataCode"],
  ["airplaneName", "airplane", "name"],
  ["airplaneIataTypeCode", "airplane", "iataTypeCode"],
  ["airportName", "airport", "name"],
  ["airportIataCode", "airport", "iataCode"],
])
  catalogue[`$fakerjs.Airline.${name}`] = ["airline", method, undefined, field];
Object.freeze(catalogue);
export const fakerVariableNames = Object.freeze(Object.keys(catalogue));
export function fakerVariable(name) {
  if (!Object.hasOwn(catalogue, name)) return undefined;
  // Only the English locale is loaded, and only when a supported variable is used.
  if (!provider) {
    const started = performance.now();
    try {
      provider = require("@faker-js/faker/locale/en").faker;
    } finally {
      providerLoadMs = Math.max(0, Math.round(performance.now() - started));
    }
  }
  const faker = provider;
  const [group, method, options, field] = catalogue[name];
  const generated =
    options === undefined
      ? faker[group][method]()
      : faker[group][method](options);
  const result = field === undefined ? generated : generated[field];
  const value = result instanceof Date ? result.toISOString() : result;
  if (
    !["string", "number", "boolean"].includes(typeof value) ||
    Buffer.byteLength(String(value)) > 65536
  )
    throw Error("Faker变量输出无效或超过64KiB");
  return value;
}
