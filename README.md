# Rescue Card

A patient-facing SMART on FHIR app that turns a health record into an emergency card for a phone's lock screen.

Cars carry a standard rescue sheet, so crews know what matters before they start cutting. Rescue Card applies the same idea to an older adult who takes many medications: the lock screen shows a few plain alerts (e.g., "Blood thinner"), and a QR code opens the full summary.

**Student prototype with fictional patients only. Do not use it with real health information or in a real emergency.**

- **App:** https://sizzybee.github.io/Smart-App/
- **Sandbox:** SMART Health IT, FHIR R4 (`https://launch.smarthealthit.org`)
- **Launch mode:** patient standalone launch

## Launch instructions

1. Open https://sizzybee.github.io/Smart-App/
2. Click **Sign in as the demo patient**. There are no settings or passwords to enter.
3. On the sandbox page, click **Approve**.
4. You should see "Choose what your lock screen shows" and a card for Rosa Testwell, who has 12 active prescriptions.
5. Click **Make my card**, then scan the QR code with another phone. An International Patient Summary opens.
6. Click **Turn off my QR code**, then scan again. The summary no longer opens.

**If the demo patient is missing:** the sandbox is public, so records can be changed or removed. Click **Choose another sandbox patient**, or restore Rosa by sending `test-data/demo-patient.json` as a `POST` to `https://r4.smarthealthit.org` with the header `Content-Type: application/fhir+json`.

## Requirement 1: Working app and clear purpose

**Who it is for:** older adults who take many medications.

**Problem:** in an emergency, a patient may not be able to list their medications, and a responder cannot read 12 drug names on a lock screen.

**What the user can do:** choose what the card shows, make a lock screen image, share a full summary by QR code, and turn that QR code off if the phone is lost.

**What changed from the starter app:**

- Medications are grouped into four sourced emergency alerts.
- The app draws a lock screen image sized for the patient's iPhone.
- Each card has a best-before date, and its QR code expires with it.
- The patient can turn off a QR code from the app or from a separate turn-off link.
- Failed, refused, and empty results are shown differently. In the starter app, a failed search appeared as "None recorded".
- Stopped, inactive, and resolved records are left off the card.
- The app requests fewer permissions.

## Requirement 2: FHIR data retrieval and use

| Resource | Request | Use |
| --- | --- | --- |
| Patient | `GET Patient/{id}` | Name, birth year, and gender |
| AllergyIntolerance | `GET AllergyIntolerance?patient={id}` | Allergy alert, sorted by `criticality` |
| MedicationRequest | `GET MedicationRequest?patient={id}` | Medication alerts and prescription count |
| Condition | `GET Condition?patient={id}` | Conditions the patient chooses to show |

The code is in `record.js`. The patient ID comes from the sign-in response, not from the code. Each allergy, medication, and condition refers back to that Patient through its `patient` or `subject` reference.

### Medication alert groups

| Alert | Why it is included | Source |
| --- | --- | --- |
| Blood thinner | Anticoagulant use is a risk criterion when injured patients are triaged | [National Guideline for the Field Triage of Injured Patients, 2021](https://pmc.ncbi.nlm.nih.gov/articles/PMC9323557) |
| Low blood sugar risk | Insulin and oral diabetes medicines are a leading cause of emergency hospital stays from medicines in older adults | [JAMA Internal Medicine commentary](https://pmc.ncbi.nlm.nih.gov/articles/PMC4428672) |
| Steroid medicine | People on long-term steroids can be at risk of adrenal crisis | [Clinical Medicine, 2020](https://pmc.ncbi.nlm.nih.gov/articles/PMC7385786) |
| Antiplatelet medicine | Raises the risk of serious bleeding in older adults, even after minor injury | [South East Scotland Major Trauma Guidelines](https://rightdecisions.scot.nhs.uk/south-east-scotland-major-trauma-guidelines/reception-resuscitation/silver-trauma) |

Beta blockers were considered and left out, since [one study](https://pmc.ncbi.nlm.nih.gov/articles/PMC4231268) questioned the common belief that they hide signs of shock in older trauma patients.

## Requirement 3: SMART workflow and settings

The app uses the [fhirclient](https://github.com/smart-on-fhir/client-js) library, version 3.0.1. Settings are in `launch.html`, and the return is handled in `app.js`.

| Setting | Value | Meaning |
| --- | --- | --- |
| Launch type | Patient standalone | The app starts on its own, not inside an EHR |
| `iss` | The sandbox's FHIR R4 address | The library reads `/.well-known/smart-configuration` there to find the authorization and token addresses |
| `clientId` | `my_web_app` | Names the app. It is public, unlike a client secret, and grants no access, unlike a token |
| `redirectUri` | `index.html` | Where the browser returns. It must match the registered address, so a code cannot be sent elsewhere |

| Scope | Why it is needed |
| --- | --- |
| `launch/patient` | Tells the app which patient the sign-in is for |
| `patient/Patient.read` | Identity on the card |
| `patient/AllergyIntolerance.read` | Allergy alert |
| `patient/MedicationRequest.read` | Medication alerts |
| `patient/Condition.read` | Conditions |

The app never asks to change a record. Granted scopes can differ from requested ones, so `record.js` checks them before each search.

**Sequence:**

1. `FHIR.oauth2.authorize()` sends the browser to the authorization server with the scopes and a PKCE challenge.
2. The patient approves, and the server returns the browser to `index.html` with a short-lived authorization code.
3. `FHIR.oauth2.ready()` exchanges the code and the PKCE verifier for an access token. The response also identifies the patient.
4. Each FHIR request carries the access token.

## Requirement 4: Accurate and understandable information

| Situation | What the card says |
| --- | --- |
| Nothing recorded | "Allergies unknown. Nothing recorded. This does not mean none." |
| Request failed, or permission not given | "Allergies unknown. Could not be checked." |
| The record states no known allergies | That statement, marked "As recorded by the hospital" |
| The record says none known and also lists an allergy | The allergy, with a warning in the app |
| The patient hides an alert | "Some alerts are hidden" |

Alerts always appear in the same order, with a symbol and words, so they do not rely on colour alone. The card also says that a prescription on file does not mean it was taken today.

## Requirement 5: Responsible development

**Synthetic data:** all patients are fictional. Rosa Testwell was written for this project.

**Secret protection:** the repository has no passwords, tokens, or client secrets. The access token stays in the browser tab's session storage, and signing out clears it. The code that turns off a QR code is kept in the browser that made the card, and the encryption key is never stored.

**Limitations:**

- Medications are matched by name, so an unlisted brand or a misspelling is missed. The groups have not been reviewed by a clinician.
- The app cannot tell how long someone has taken a steroid, or whether any medication is being taken.
- The saved image does not update. The words stay visible after the QR code is turned off or expires.
- The QR code has no PIN, because an unconscious patient cannot give one. Anyone who scans it can read the summary.
- The summary is hosted on a public demo server, which is not suitable for real data.
- Up to 200 records of each type are loaded. The app says so if there are more.
- The summary has not been formally validated against the IPS profiles.

## Requirement 6: "Kill the Clipboard" feature

**What it shares:** current problems, allergies, and medications, as an International Patient Summary (IPS).

**How it works:** the browser builds the IPS as a FHIR document, encrypts it with a new 256-bit key, and uploads only the encrypted file. The file's address and key go into a SMART Health Link, which becomes the QR code. The host never receives the key. The code is in `health-link.js`.

**How it reduces repeated entry:** the same QR code works at a check-in desk, so the patient does not need to list 12 medications from memory.

**What works now:** making, scanning, expiring, and turning off a link.

**Planned:** a responder view designed for this app, and clinical review of the medication groups.

## Files

| File | Purpose |
| --- | --- |
| `launch.html` | Starts SMART authorization |
| `index.html`, `app.js`, `style.css` | The page, the patient's choices, and completing authorization |
| `record.js` | Reads and sorts the FHIR record |
| `medication-groups.js` | The four alert groups and their sources |
| `card.js` | Draws the lock screen image |
| `health-link.js` | Builds the IPS and the SMART Health Link |
| `off.html` | Turns off a QR code from another device |
| `launch/launch.html` | Chooses another sandbox patient |
| `test-data/demo-patient.json` | The fictional demo patient |

Built from the [Break the Code starter app](https://github.com/samoanGuy7/Smart-App), with AI assistance.
