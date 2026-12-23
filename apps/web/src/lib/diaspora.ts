import extra from "./diaspora-extra.json";

export type Association = { name: string; location: string; url: string };
const directory =
  "https://africandirectory.com.au/african-associations-organisations-and-groups/";
const source = (
  name: string,
  location: string,
  url = directory,
): Association => ({ name, location, url });

// Public research leads only. No inference of partnership, future events or consent.
export const associations: Record<string, Association> = {
  ...extra,
  CD: source(
    "Communauté Congolaise du Canada",
    "Ottawa–Gatineau · CA",
    "https://cccottgat.ca/wp-content/uploads/2025/06/Ceremonie_Levee_Drapeau_CCCOG_0633025.pdf#page=1",
  ),
  CI: source(
    "Association Ivoirienne de France",
    "FR",
    "https://aifakwaba.org/",
  ),
  CM: source(
    "Association des Professionnels Camerounais de la Diaspora",
    "FR",
    "https://apcd237.org/",
  ),
  GH: source(
    "Ashanti Akim Community Organisation",
    "London · GB",
    "https://aaco.org.uk/2026/04/06/aaco-joins-ghanas-69th-independence-celebration-in-london-march-2026/",
  ),
  TG: source(
    "Communauté des Togolais du Canada",
    "CA",
    "https://ctccanada.ca/",
  ),
  BJ: source(
    "Association des Béninois du Québec",
    "Québec · CA",
    "https://www.consulat-benin.ca/associations-b%C3%A9ninoises-au-canada",
  ),
  ST: source("SANTUGA", "Porto · PT", "https://santuga.org/"),
  MW: source(
    "Malawi Manchester Association",
    "Manchester · GB",
    "https://malawimanchester.co.uk/",
  ),
  NG: source(
    "The Nigerian Community Association of Queensland",
    "Queensland · AU",
  ),
  SL: source("Sierra Leonean Community in Canberra", "Canberra · AU"),
  KE: source("Kenyans in Sydney Welfare Association", "Sydney · AU"),
  SS: source(
    "South Sudanese Community and Youth Association of NSW",
    "NSW · AU",
  ),
  TZ: source("Tanzania Community Association Victoria", "Victoria · AU"),
  ZA: source(
    "Northern Territory South African Association",
    "Northern Territory · AU",
  ),
  ZW: source("Zimbabwe Darwin Community", "Darwin · AU"),
  BI: source("Australian Burundian Community in Victoria", "Victoria · AU"),
  SO: source("Somali Community of Australia", "Victoria · AU"),
  SD: source("Sudanese Community Association of Victoria", "Victoria · AU"),
  ZM: source("The Zambian Association of Victoria", "Victoria · AU"),
  UG: source(
    "Uganda the Pearl of Africa Victoria Association",
    "Victoria · AU",
  ),
};
