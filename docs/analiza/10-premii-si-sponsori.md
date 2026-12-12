# 10 — Premii reale și sponsori

**Status:** decizie owner, 9 dec 2026 (D21). Documentul e planificare; codul se scrie pe 12 dec.

## 1. Ideea, într-o propoziție

**Organizatorul pune premii pe harta festivalului, acolo unde vrea să ajungă publicul.**

Același mecanism are trei folosiri:

| Unde pune premiul | Ce obține | Scenariul din demo |
|---|---|---|
| La scena mică | Public pentru un artist emergent | S1 |
| Într-o zonă liberă | Mai puțină aglomerație la scena mare | S2 |
| La standul unui sponsor | Oameni la stand | S3 și cufărul cu voucher |

## 2. Cine cu cine lucrează

- **Clientul nostru e organizatorul.** El folosește panoul de admin. Modelul de venit (ipoteză, nevalidată): licență per eveniment.
- **Sponsorii sunt deja ai organizatorului.** Organizatorul nu le vinde nimic prin BeyondFest și nu revinde produsul. Îl folosește ca să le aducă public la standuri și ca să le poată arăta cifre.
- **Sponsorul nu are cont și nu face nimic în aplicație.** Dă premiile organizatorului, ca la orice festival.
- **Participantul** câștigă premii pentru că explorează.

## 3. Două feluri de recompense

| | Obiecte de joc | Premii reale |
|---|---|---|
| Exemple | monede, smarald, diamant, coroană | voucher de cafea, tricou, băutură |
| Valoare în G | da | nu |
| Intră în clasament | da | nu |
| Se pot pune miză la duel | da | da, din 12 dec (decizie owner): premiul trece la câștigător |
| Unde apar | cufere, obiecte pe hartă, recompense de misiune | la fel |
| Ce faci cu ele | rămân în inventar | le ridici de la punctul de premii |

Pe scurt: **G-ul e pentru clasament, premiile sunt pentru ridicat.**

## 4. Drumul unui premiu

1. **Organizatorul îl adaugă în catalog:** nume, câte bucăți are și de unde se ridică. Îl pune într-un cufăr, pe un obiect sau ca recompensă de misiune.
2. **Participantul îl câștigă în joc.** Îl vede în inventar, cu eticheta „De ridicat” și locul de ridicare.
3. **Merge la punctul de premii.** E o zonă pe hartă, amenajată de organizator; aplicația îl conduce acolo. Codul premiului apare doar când e în zonă.
4. **Personalul apasă „Ridicat”** în panoul organizatorului. Codul nu mai poate fi folosit.

Locul de ridicare se alege la fiecare premiu. Implicit e punctul de premii al organizatorului; poate fi și standul sponsorului.

## 5. Reguli

- **Organizatorul decide tot:** ce premii, câte, unde și când. Fără acordul lui nu există premii reale în joc.
- **Fără „primul venit câștigă”.** Stocul se împarte pe intervale orare, ca să nu câștige doar cine aleargă. Când stocul s-a terminat, cufărul dă doar obiecte de joc.
- **Premiile nu au valoare în G** și nu intră în clasament.
- **Premiile pot fi miză la duel** (decizie owner, 12 dec, 15:40, schimbată față de regula inițială). Se poate pune doar un premiu încă neridicat, care nu e blocat în alt duel sau la stand. Câștigătorul îl primește cu tot cu dreptul de ridicare, o singură dată. La un festival real, asta se verifică cu juristul, odată cu regulamentul de campanie: un duel pe bunuri reale poate fi văzut ca pariu.
- **Codul e de unică folosință** și e verificat de server. O captură de ecran nu poate fi folosită a doua oară.
- **Fără date personale.** Ridicarea se face cu codul din aplicație.
- **Serverul e autoritar:** premiul se acordă în aceeași tranzacție cu deschiderea cufărului și nu poate depăși stocul, nici la cereri simultane.
- **La un festival real** e nevoie de un regulament de campanie, de limită de vârstă la sponsorii de alcool și de verificarea impozitului pe premii. Se confirmă cu un jurist înainte de pilot.

## 6. Ce vede organizatorul

- premii acordate și premii ridicate;
- vizitatori unici pe fiecare zonă (intrarea în zonă, doc 09);
- cufere deschise pe zonă.

Cifrele de pe zona unui sponsor sunt ce îi arată organizatorul sponsorului. Sunt vizite și premii ridicate, nu vânzări, și așa le numim.

## 7. În demo

- Sponsorul e **fictiv**: cafeneaua „Boabe & Bas” (propunere de nume), cu standul în Sponsor Corner.
- Cufărul pe care organizatorul îl pune live e la standul sponsorului și conține un teanc de monede și un **voucher de cafea**, etichetat „Premiu demo — fără valoare reală”.
- Ioana îl deschide și vede voucherul în inventar, cu „De ridicat de la: Punctul de premii”.
- Dacă felia de ridicare e gata: Ioana arată codul, organizatorul apasă „Ridicat”, iar cifra „Premii ridicate” urcă de la 0 la 1.

Demo-ul nu se lungește: e același cufăr care se arăta oricum.

## 8. Cum o spunem în pitch

> „Organizatorul pune premii pe hartă, acolo unde vrea să ajungă publicul: la scena mică, într-o zonă liberă sau la standul unui sponsor. Participantul le găsește prin cameră și le ridică de la punctul de premii. Sponsorul primește oameni la stand, iar organizatorul are cifrele.”

Întrebări probabile:

| Întrebare | Răspuns |
|---|---|
| „Cine plătește?” | Organizatorul, printr-o licență per eveniment. E o ipoteză; următorul pas e un pilot. |
| „Ce câștigă sponsorul?” | Vizitatori la stand și cifre agregate. Nu promitem vânzări. |
| „E joc de noroc?” | Nu. Participarea nu costă, premiile nu se pariază și oricine îndeplinește condiția primește premiul, în limita stocului. La un festival real există un regulament de campanie. |
| „Premiile din demo sunt reale?” | Nu. Sponsorul e fictiv, iar voucherul e etichetat „demo”. |

## 9. Ce construim

| Ce | Prioritate | Cost estimat |
|---|---|---|
| Tipul „premiu” în catalog (fără G, cu loc de ridicare) și voucherul demo în cufărul din Sponsor Corner; apare în recompensa cufărului și în inventar cu eticheta „De ridicat” | P0, în feliile de cufăr | ~30 min |
| Zona „Punct de premii”, în seed | P0, odată cu zonele | inclus |
| **Ridicarea:** codul arătat în zonă, butonul „Ridicat” în admin, stocul, cifrele „Premii acordate” și „Premii ridicate” | **P1, primul lucru după M3, înaintea duelului** (decizie owner) | 1–1,5 ore |
| Premiu ca recompensă de misiune (S3) | P1, după ridicare | mic |

Dacă ridicarea nu apucă să fie gata, voucherul rămâne în inventar, iar ridicarea cu cod se spune în pitch ca pas următor, fără să afirmăm că merge.

Teste de invariant pentru felia de ridicare: un premiu nu se acordă peste stoc; un cod se validează o singură dată; un premiu ridicat sau blocat (în alt duel sau la stand) nu poate fi pus miză; la duel, premiul trece la câștigător o singură dată.

## 10. Mai târziu (nu în concurs)

- premii pentru primii din clasament, la finalul zilei;
- cufere care apar doar în pauzele dintre concerte;
- raport pentru sponsor, exportabil;
- premii oferite de artiști (un tricou semnat, o întâlnire).
