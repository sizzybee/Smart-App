# Care Circle

A patient-facing SMART on FHIR app that lets an older adult share different parts of their health record with different helpers, and turn off each person's access at any time.

**Student prototype with fictional patients only. Do not use it with real health information.**

- **App:** https://sizzybee.github.io/Smart-App/
- **Sandbox:** SMART Health IT, FHIR R4 (`https://launch.smarthealthit.org`)
- **Launch mode:** patient standalone launch

## Launch instructions

1. Open https://sizzybee.github.io/Smart-App/
2. Click **Sign in as Rosa, the demo patient**. There are no settings or passwords to enter.
3. On the sandbox page, click **Approve**. You should see "Rosa's care circle".
4. Under **Add someone**, type a name, choose who they are, and click **Share**.
5. Write down the 4-digit code, then scan the QR code with a phone or click **See it as they will**. Enter the code to open the summary.
6. Under **Who can see your information**, click **Turn off**. The link stops working.

**To see change alerts:** share with one or two people first. Then send `test-data/after-doctor-visit.json` the same way as below, and sign in as Rosa again in the same browser. The app shows that a dose changed, one medicine stopped, and one is new. Sending `test-data/demo-patient.json` puts her record back.

Please do not enter a wrong code five times. The published code for the shared demo host suggests that this could turn off other people's links as well.

**If Rosa is missing:** the sandbox is public, so records can be changed or removed. Click **Choose another patient**, or restore Rosa by sending `test-data/demo-patient.json` as a `POST` to `https://r4.smarthealthit.org` with the header `Content-Type: application/fhir+json`.

## Requirement 1: Working app and clear purpose

**Who it is for:** older adults with several health conditions who get help from more than one person.

**Problem:** many older adults share their patient portal password with a helper. In [one interview study](https://www.ncbi.nlm.nih.gov/pmc/articles/PMC6240158/), patients who did this were not aware of everything their caregivers could then see. A neighbour who checks in does not need the same information as a daughter.

**What the user can do:** choose what each helper sees, preview it, add a personal note, share it for a set time, and turn it off. When the record changes, the app tells the patient privately, and they choose who gets an update.

**What changed from the starter app:**

- One summary for everyone became a separate, limited summary for each helper.
- Each link needs a 4-digit code and has an end date.
- The patient can change or turn off each person's access.
- The app compares each shared copy with the current record and shows the patient what is out of date. Helpers are not told until the patient sends an update.
- The patient can write each helper a private note.
- Helpers get their own plain-language page, designed for large, readable text.
- Failed, refused, withheld, and empty information are shown differently. In the starter app, a failed search appeared as "None recorded".
- Stopped, inactive, and resolved records are left out.

## Requirement 2: FHIR data retrieval and use

| Resource | Request | Use |
| --- | --- | --- |
| Patient | `GET Patient/{id}` | Name and birth year |
| MedicationRequest | `GET MedicationRequest?patient={id}` | Medicines to share |
| AllergyIntolerance | `GET AllergyIntolerance?patient={id}` | Allergies to share, with `criticality` |
| Condition | `GET Condition?patient={id}` | Health conditions to share |

The code is in `record.js`. The patient ID comes from the sign-in response, not from the code. Each record refers back to that Patient through its `patient` or `subject` reference.

A few medicines are marked with a plain note, such as "Blood thinner". The groups and their sources are in `medication-groups.js`.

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
| `patient/Patient.read` | Name and birth year |
| `patient/MedicationRequest.read` | Medicines |
| `patient/AllergyIntolerance.read` | Allergies |
| `patient/Condition.read` | Health conditions |

The app never asks to change a record. Granted scopes can differ from requested ones, so `record.js` checks them before each search.

**Sequence:**

1. `FHIR.oauth2.authorize()` sends the browser to the authorization server with the scopes and a PKCE challenge.
2. The patient approves, and the server returns the browser to `index.html` with a short-lived authorization code.
3. `FHIR.oauth2.ready()` exchanges the code and the PKCE verifier for an access token. The response also identifies the patient.
4. Each FHIR request carries the access token.

Only the patient signs in. Helpers never receive the access token or a way into the hospital record.

## Requirement 4: Accurate and understandable information

| Situation | What the helper sees |
| --- | --- |
| The patient chose not to share a section | "Not shared with you" (FHIR `withheld`) |
| Nothing recorded, or it could not be loaded | "Not known. This does not mean there are none." (FHIR `unavailable`) |
| The record states no known allergies | That statement |
| Anything is shared | "This is what Rosa chose to share. It may not be everything." |

The patient is told if information fails to load, if a permission was not given, if the record contradicts itself, or if they leave out an allergy. The patient's preview and the helper's page use the same code, so they match.

## Requirement 5: Responsible development

**Synthetic data:** all patients are fictional. Rosa Testwell was written for this project.

**Privacy:** each shared file holds only the chosen items, the patient's name, and their birth year. Fields such as the reason for a prescription are removed, since they could reveal a condition the patient chose to hide.

**Secret protection:** the repository has no passwords, tokens, or client secrets. The access token stays in the browser tab's session storage, and signing out clears it. To find changes and send updates, the browser that made a link keeps the helper's name, note, and end date, the item names from the record when it was shared, the encryption key, and a token that can update or turn off the link. This stays on the patient's device, but anyone who can use that browser could reach it. The 4-digit code is never saved.

**Limitations:**

- A shared summary is a snapshot. The patient sees that it is out of date only when they sign in, and it changes only when they send an update. A copy more than 30 days old asks the helper to check with the patient.
- Changes are found by comparing names and record numbers, so a spelling change can look like one medicine stopping and another starting.
- After an update, earlier encrypted copies stay on the host until the link ends or is turned off. For this reason, taking something away from a helper always makes a new link and turns off the old one.
- Turning off a link stops it from being opened again. It cannot erase a page that is already open, a screenshot, or something a helper remembers.
- A medicine can hint at a hidden condition (e.g., insulin and diabetes).
- Links can only be updated or turned off from the browser that made them. Otherwise, they end on their end date.
- A 4-digit code relies on the host limiting wrong guesses. The summaries are on a public demo host, which is not suitable for real data.
- Medicine notes are matched by name and have not been reviewed by a clinician.
- The app has not been tested with older adults, and the summary has not been formally validated against the IPS profiles.

## Requirement 6: "Kill the Clipboard" feature

**What it shares:** the medicines, allergies, and health conditions the patient picks, as a patient summary based on the International Patient Summary (IPS).

**How it works:** the browser builds a FHIR document, encrypts it with a new 256-bit key, and uploads only the encrypted file. The file's address and key go into a SMART Health Link, which is sent as a link or shown as a QR code. The host never receives the key, and it asks for the code before releasing the file. The code is in `summary.js` and `health-link.js`.

**How it reduces repeated entry:** a daughter at an appointment or a new home care worker can open the current list, so nobody has to rewrite or recite it.

**What works now:** making, scanning, opening, updating, changing, expiring, and turning off a link.

**Planned:** a record of who opened each link, and testing with older adults and caregivers.

## Files

| File | Purpose |
| --- | --- |
| `launch.html` | Starts SMART authorization |
| `index.html`, `app.js`, `style.css` | The patient's page, and completing authorization |
| `record.js` | Reads and sorts the FHIR record |
| `summary.js` | Builds and displays what one helper sees |
| `health-link.js` | Encrypts, shares, opens, and turns off links |
| `view.html` | The helper's page |
| `medication-groups.js` | Medicines worth knowing about, and their sources |
| `launch/launch.html` | Chooses another sandbox patient |
| `test-data/demo-patient.json` | The fictional demo patient |
| `test-data/after-doctor-visit.json` | Changes three of her medicines, to show change alerts |

Built from the [Break the Code starter app](https://github.com/samoanGuy7/Smart-App), with AI assistance.
