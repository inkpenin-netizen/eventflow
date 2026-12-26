# Operating EventFlow

## Organizers

Open **Events → Manage events** to access the original organizer. Create an event, choose its status and configure its registration fields, duplicate rules, attendance mode, privacy statement and branding. Publish the event to accept registrations. Return via **Smart tags**. Use the event picker to select the correct workspace. The original portal and smart tags share the selected event slug. Inactive and archived events have restricted operations.

**Tag templates** lets you upload an image, self-contained SVG or single-page PDF. Maximum file size is 12 MiB. PNG, JPEG and WebP are supported. PDF and SVG are rasterized for safe reuse. Pixel artwork and the preview retain the source proportions. Position the background using percentages of the remaining space. Drag the QR, resize its corner, or set its top-left X and Y in millimetres. Locking the aspect ratio scales the placement with the dimensions. Unlock to set a different shape. A square QR includes its white border. Save edits as new versions. Previous batches keep their original version. Clone an approved design into another administered event.

Use **Settings** to set a serial prefix, same-period re-entry rule, the list of permitted lead fields and a lead retention interval. Use registration settings in the original portal for the event form. Visitor type on that form, such as Farmer, is independent from the physical pass category, such as Visitor or VIP. Change pass category under **Registrations** before locking a tag.

## Print production

1. Choose **QR generation**, confirm the event and template, and enter the batch name, quantity and prefix. Advanced options set the first serial and issuance mode. Leave ordinary bulk tags unassigned. For personalized tags, select eligible registrations with the same pass category. A personal name or company on the artwork requires pre-assignment.
2. Choose **Configure**. For the reference setup use 200 × 20 mm tags, A3 landscape, 5 mm margins, 2 mm gaps and 0 mm bleed. These are editable assumptions. The full sheet holds 2 columns × 13 rows. For 30,000 tags the last sheet has 22. Auto-rotate chooses the orientation that fits more tags in a uniform grid. Bleed reserves additional white space around the trim line. It does not synthesize edge artwork.
3. Inspect **Preview print sheet**. Download an individual proof and a sample sheet. These use unassignable codes. Verify logo and sponsor text, bleed, registration, cutting tolerance and dimensions on the approved stock. Measure with a ruler after printing at **Actual size / 100%**. Turn off shrinking, scaling and fit-to-page. Keep four white modules around the QR. Check multiple QR scans before releasing a run.
4. Confirm **Generate tags** once. Wait for Tags ready under **Print batches**. Choose **Prepare PDF**. Use zero tags per file for a single PDF. For ZIPs, use a multiple of the sheet capacity to minimize partially filled sheets. The split limit is 500 parts. Download the file and the serial manifest. Never double-print the same job. A reprint contains the same QR tokens.
5. Print and scan a small live pilot first. Check first, middle, last and edge tags at the actual entry desk. Record production using **Mark printed** after printing. Restrict downloaded files to authorized print staff. Destroy misprints and unused copies securely.

## Stall and counter logins

Open **Portal access** in the smart tag organizer. Choose the correct event. The three links point to the same visitor and tag database. They work when the event is published or active. For a private test, use dummy names and emails in separate tabs of your browser. Cloud preview links are private to the preview owner.

- **Stall registration** lets an exhibitor submit a company name, stall number, contact name, phone and email. Under **Stall requests**, choose **Review**. Verify the booking and contact independently before assigning a stall. You can choose an existing stall, add a stall to an exhibitor or create the exhibitor and stall together. Select **Approve & create link** or decline an invalid request.
- **Add stall login** creates an invitation directly without a request. Each email has one stall assignment per event. Different users can share a stall. Each login can scan, edit and export only its own stall’s consented leads.
- **Add counter login** creates an invitation for a named operator and counter. The operator can verify visitors, register walk-ins, assign wristbands and view their own admission history. The server applies the assigned counter name.
- Copy the private link before closing the dialog. Give it to the verified contact individually. No invitation email is sent. They open the link, choose a password of 12 to 128 characters and sign in automatically. The link expires in 48 hours and works once. For later visits they use **Stall sign-in** or **Entry counter** with their invited email and password.
- In **Portal logins**, use **New link** or **Reset** to invalidate the previous link, password and sessions and issue a replacement. **Revoke** removes this portal login immediately. Existing admissions and leads remain. Access through a separate original EventFlow staff identity or email grant must be managed separately. Sign out using the arrow in the top bar or **Profile** on shared devices.

## Desk operators

Use **Portal access → Add counter login** for the dedicated entry link. The original staff invitation workflow remains available through **Settings → Managers & operators**. Operators open the tag portal, confirm the event and select **Scan**. A mobile camera requires HTTPS or localhost. Grant permission and use the rear-facing camera. A QR image, hardware reader or manual entry is also supported. Present just one QR to the camera or image reader.

1. Scan the emailed pass, paste its link, enter a registration ID or look up a unique mobile number. Confirm the visitor’s name, email, mobile, company and other registration details before scanning the band. The QR stores only a random identifier. The assigned band resolves to this same registration, including future corrections. If an existing serial is shown, verify that same wristband.

   To check an already linked wristband, scan its QR as the first input at the entry counter. Review the linked visitor details, then choose **Start over** to leave without recording another admission. The lead scanner shows only the contact fields the organizer permits after visitor consent.
2. For an unregistered visitor, open **Walk-in**, fill the event’s required fields, obtain consent and continue. The original registration service enforces duplicate rules. Look up an existing record if prompted. Email delivery requires the original provider configuration.
3. Scan the physical tag. Confirm sharing only with permission for the stated fields. Check the counter name. Enable **Record admission** at an entrance or clear it for issuance only. Confirm assignment. Wait for the server’s success screen before handing over the band. Scanning resets after seven seconds. For an uncertain network outcome verify the visitor’s current serial before trying again.
4. For lost or damaged tags an administrator uses **Tag inventory → Manage**. Select REPLACED and enter the available replacement serial and reason. LOST blocks the original and permits later replacement. VOID closes the tag. Previous records remain auditable. A cancelled EventFlow registration blocks access.

## Exhibitors

For a dedicated portal login, follow the setup link from your organizer, then use **Stall sign-in**. Organizers using their existing identity provider can also grant company or staff access in **Exhibitors → EventFlow email access**. These email grants use the original authenticated portal URL.

Choose **Scan visitor** and verify the stall. Use the physical QR token. An ordinary exhibitor cannot use a guessed serial to look up a person. A valid consented scan immediately records a lead. Closing the details dialog keeps the visit. Add interest, priority, notes, follow-up date and status as needed. Scanning the same visitor at the same stall increments visits. Another stall gets an independent lead. **Leads** supports filters and search. Dedicated stall logins and company administrators can export permitted fields for their own scope. Users assigned the legacy stall staff role cannot export.

Withdrawing sharing permission blocks future lead lookup and exports. It cannot recall previous downloads. Follow the event’s policy for removal requests and exports. Administrators can review expired lead data in **Settings** and confirm its removal. This removes matching lead notes and visits. The original registration master, print files, attendance and external downloads have separate retention requirements.
