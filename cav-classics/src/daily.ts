import type { Lang } from "./store";
export type Quote = { t: string; tr: string; by: string };
export const QUOTES: Record<Lang, Quote[]> = {
  lat: [
    { t: "Festina lente.", tr: "Affrettati lentamente.", by: "motto attribuito ad Augusto" },
    { t: "Carpe diem.", tr: "Cogli l'attimo.", by: "Orazio, Odi I,11" },
    { t: "Errare humanum est.", tr: "Sbagliare è umano.", by: "proverbio latino" },
    { t: "Repetitio est mater studiorum.", tr: "La ripetizione è la madre dello studio.", by: "proverbio latino" },
    { t: "Non scholae, sed vitae discimus.", tr: "Non per la scuola, ma per la vita impariamo.", by: "Seneca, Epistole 106" },
    { t: "Audentes fortuna iuvat.", tr: "La fortuna aiuta gli audaci.", by: "Virgilio, Eneide X" },
    { t: "Labor omnia vicit improbus.", tr: "Una fatica ostinata vinse ogni cosa.", by: "Virgilio, Georgiche I" },
    { t: "Homo sum: humani nihil a me alienum puto.", tr: "Sono un uomo: nulla di umano ritengo estraneo a me.", by: "Terenzio, Heautontimorumenos" },
    { t: "Non omnis moriar.", tr: "Non morirò del tutto.", by: "Orazio, Odi III,30" },
    { t: "Gutta cavat lapidem.", tr: "La goccia scava la pietra.", by: "da Ovidio, Ex Ponto IV" },
  ],
  grc: [
    { t: "Γνῶθι σεαυτόν.", tr: "Conosci te stesso.", by: "iscrizione del tempio di Delfi" },
    { t: "Μηδὲν ἄγαν.", tr: "Nulla di troppo.", by: "massima delfica" },
    { t: "Πάντα ῥεῖ.", tr: "Tutto scorre.", by: "formula attribuita a Eraclito" },
    { t: "Ἓν οἶδα ὅτι οὐδὲν οἶδα.", tr: "So di non sapere.", by: "formula tradizionale su Socrate" },
    { t: "Ἀρχὴ ἥμισυ παντός.", tr: "Il principio è metà del tutto.", by: "proverbio greco" },
    { t: "Χαλεπὰ τὰ καλά.", tr: "Le cose belle sono difficili.", by: "proverbio greco" },
    { t: "Γηράσκω δ᾽ αἰεὶ πολλὰ διδασκόμενος.", tr: "Invecchio imparando sempre molte cose.", by: "Solone" },
    { t: "Ὁ βίος βραχύς, ἡ δὲ τέχνη μακρή.", tr: "La vita è breve, l'arte è lunga.", by: "Ippocrate, Aforismi" },
  ],
};
export const dayNo = () => { const d = new Date(); return Math.floor((Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())) / 864e5); };
