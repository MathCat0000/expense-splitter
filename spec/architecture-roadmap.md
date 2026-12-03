# Expense Splitter: architecture roadmap for external review

**Status: proposed for review.** The released product is a single-user React and TypeScript application with browser-local persistence. The proposed next version lets members of a group record and read shared expenses from different devices. Django and PostgreSQL are the chosen backend technologies. The milestone order, responsibility boundaries, and exit criteria are open for review. [Released frontend](https://github.com/MathCat0000/expense-splitter/tree/v1.0-frontend)

**The question I would most like reviewers to answer:** Which is the first milestone you would change, what concrete scenario exposes its weakness, and what evidence would convince you it is safe to proceed?

## Starting point and intended change

In the released frontend, the expense form collects the amount, payer, and participants. It calls TypeScript domain functions to normalize the amount and calculate shares, then dispatches the completed expense. The reducer updates group state, the store attempts to persist it in `localStorage`, and the group view derives balances from expenses and settlements. For an equal split, the form supplies participants in the stable order of group members. That detail determines who receives the extra cent when an amount does not divide evenly. [Domain model](domain-model.md) · [Mathematical model](mathematical-model.md) · [Behavior catalog](behavior-catalog.md)

In the proposed shared version, React submits the expense details and the selected split method. Django authenticates the account, checks access to the group, validates the payer and participants, and calculates the accepted shares. PostgreSQL commits the expense and its shares together. A second member can then read the expense and its effect on balances from another device. React can still preview a split before submission.

M1 and M2 can proceed in parallel. They converge in M3. M4 delivers the first shared feature, and M5 makes it available for external testing. **Every milestone after the released frontend is proposed.**

## M0 — Establish the frontend reference

**Proposal.** Use the tagged `v1.0-frontend` release as the baseline. Select representative cases that record the input, the expected share for each member, and the resulting balances. Mark any behavior that requires a product decision before it is carried forward.

**Rationale.** Two implementations can agree on the group total while assigning money to different people. Likewise, a group can still sum to zero after a creditor receives too much. Both failures would escape a test that checked only the total.

**Question for reviewers.** Suppose balances are `−100`, `+30`, and `+70`. Should the app accept a payment of `80` from the debtor to the first creditor? The current reducer caps the payment at the payer’s debt and checks that the recipient is a creditor. What rule should the shared version guarantee? [Settlement validation](https://github.com/MathCat0000/expense-splitter/blob/v1.0-frontend/src/application/reducer.ts#L139-L162)

**Exit evidence.** The existing release has passed 62 tests, type checking, and a production build on a temporary checkout. The additional gate is a reviewed set of monetary cases that distinguishes behavior to preserve from behavior intentionally revised.

## M1 — Reproduce one monetary rule in Python

**Proposal.** Write a standalone Python exercise that reads a JSON expense and returns equal shares in integer minor units. Start with the existing USD `1.00` case: three members in stable group order receive `34`, `33`, and `33` cents. Reject an empty participant list. Independently test USD `0.03` for two members selected in reverse order. [Existing split tests](../src/domain/splits.test.ts)

**Rationale.** This isolates arithmetic and ordering before HTTP or persistence can obscure a difference. Python must preserve both half-up currency normalization and the identity of the member receiving a remainder.

**Question for reviewers.** Should the allocation function accept group order and selection separately, or should its caller supply participants already in canonical order? Where would you put the test that catches a caller accidentally passing display order?

**Exit evidence.** TypeScript and Python produce the same shares **by member ID** for the selected cases. Reversing selection leaves those assignments unchanged. USD `1.005` normalizes to `101` cents, and invalid input produces no successful result. This establishes parity for the isolated rule; application integration follows in M3.

## M2 — Design and test the PostgreSQL model

**Proposal.** Trace one rule through every design level: *the payer must belong to the same group as the expense*. Apply the same scrutiny to every participant receiving a share.

| Design level | Question and planned artifact |
|---|---|
| Domain | What must always hold? Produce an invariant list with valid and invalid examples. |
| Conceptual | Which entities participate, and with what cardinality? Draw the group–member–expense–share relationships, including a member who has no account. |
| Logical | Which key determines each fact? Document keys, functional dependencies, and normalization choices. For example, an expense determines its group and payer; an expense–participant pair determines one recorded share. |
| Physical | How will PostgreSQL enforce those relationships? Specify types, nullability, constraints, and stable member order. Evaluate composite references that bind both the expense and each referenced member to the same group. |
| Executable SQL | Do the proposed constraints work? Build the schema in an empty database and exercise valid writes, cross-group references, and transaction rollback. |

**Rationale.** Separate foreign keys can prove that an expense exists and a member exists while still permitting a relationship between different groups. Atomicity addresses another failure: the expense could otherwise survive an error writing its final share.

**Question for reviewers.** Can you construct a cross-group payer or share that the proposed keys would accept? If the group ID must also appear on a share, is that duplication justified by the constraint it enables?

**Exit evidence.** PostgreSQL accepts a valid expense and rejects both cross-group cases. A forced failure on the final share leaves neither the expense nor any of its shares visible to a new connection. A v1 fixture can be represented and read back with its member identities, allocation order, and monetary values intact.

## M3 — Make Django responsible for shared writes

**Proposal.** Bring the Python rules and PostgreSQL schema together behind one Django operation for recording an expense. The operation takes the authenticated actor, target group, payer, amount, and split instructions. It checks access, calculates shares, and writes the result in one transaction. Recreate the schema through Django migrations.

**Rationale.** The account identifies **who is acting**. The group member identifies **who paid or owes a share**. A signed-in organizer must be able to record an expense paid by a member who has no email or account. Client-supplied member IDs cannot establish the actor’s permission.

**Question for reviewers.** Which invariants should survive a direct database write, and which belong in the Django operation? In particular, how would you preserve the share total when an expense is edited as well as when it is created?

**Exit evidence.** Starting from an empty database, Django migrations reproduce the relevant M2 constraints. Service tests cover an authorized actor recording an expense for another payer, an unauthorized actor, a payer from another group, and a failed share write. A subsequent read returns the exact committed allocation.

## M4 — Deliver the first shared feature through React and DRF

**Proposal.** Limit the first feature to one prepared group, one currency, and equal splits. Account A submits an expense through React. Account B reads it after refreshing a separate browser session. Account C, outside the group, is denied. Django returns the accepted allocation and derived balances.

**Rationale.** This is the smallest feature that gives two people a reason to use the same application. It exercises the full trust boundary and makes the difference between a local preview and a confirmed save visible to the user.

**Question for reviewers.** If the server commits the expense but the browser loses the response, how should React recover without creating another expense? What would you require of the request contract before allowing a user to retry?

**Exit evidence.** An end-to-end test demonstrates A’s write and B’s independent read. C cannot list, retrieve, or create data in that group. A lost-response test produces one expense after recovery. The contract records the chosen session mechanism, error responses, and retry behavior.

## M5 — Deploy a preview of that feature

**Proposal.** Deploy the first shared flow over HTTPS with a non-production PostgreSQL database and demonstration accounts. Choose the frontend/API hosting arrangement by testing session handling, migrations, and operation in the target environment.

**Rationale.** A local end-to-end test cannot establish that cookies, origins, deployment configuration, and durable storage work together at the public preview URL. Testing them here limits the number of features involved in diagnosing a failure.

**Question for reviewers.** What is the smallest deployment topology you would operate for this preview? Which requirement would justify hosting React and Django on separate origins?

**Exit evidence.** Repeat the A/B/C scenario at the deployed URL. Restart Django and read back the known expense. Record the deployed commit, migration level, and smoke-test result. Accepting real user data would bring the restore requirement from M8 forward.

## M6 — Migrate existing features in independently reviewable changes

**Proposal.** Move one user-visible behavior at a time. For each change, document the new server responsibility, carry forward the relevant v1 cases, and add a case that becomes possible when multiple people share the group.

| Change | Decisive acceptance case |
|---|---|
| Groups, members, and account lifecycle | Archiving a member preserves historical references. Linking an account preserves that member’s identity. Revoked access prevents subsequent protected reads and writes. |
| Expense editing, deletion, and advanced splits | Two members edit the same expense version. The declared conflict policy is observable, and the saved expense always has one coherent set of shares. |
| Currency conversion | A later exchange-rate change leaves an existing expense explainable from its stored amount, currency, and rate. Converted shares reconcile to the converted total. |
| Balances and settlements | Two simultaneous payments cannot consume the same outstanding debt twice. The accepted payment follows the recipient-credit rule decided in M0. |
| Recurring expenses | Two requests generating the same scheduled occurrence create one expense. A group currency change before the next occurrence has a defined, tested effect. |
| Categories, filters, activity, and preferences | Filters distinguish payer from participant. Activity reflects committed changes. Each preference has an explicit account or device scope. |

**Rationale.** Each behavior introduces a different failure mode. A passing split test gives little evidence about concurrent edits or duplicate recurring expenses.

**Question for reviewers.** Which row has a prerequisite missing from this order? Which behavior would you explicitly defer from the first supported release, and what limitation would users experience?

**Exit evidence.** Each migrated behavior has a reviewed change, focused domain and integration tests, and an observable result in the preview. A parity checklist identifies implemented, intentionally changed, and deferred v1 behavior.

## M7 — Transfer browser-local groups without changing their history

**Proposal.** Offer an explicit, versioned transfer from the v1 storage envelope into an authorized shared group. Preview the import before committing it and retain the original local data until the user can verify the result. Inspect the format during M2 even though the transfer feature ships later.

**Rationale.** A browser-local owner ID cannot grant server privileges. Names and email addresses are also insufficient to establish historical identity. If the applications use different origins, the transfer mechanism must account for the shared app being unable to read the old app’s storage directly.

**Question for reviewers.** What evidence would you show the user before they accept a transfer? Which differences should block import even when the group’s final balance still sums to zero?

**Exit evidence.** Import a representative group with duplicate display names, a member without email, historical rates, and settlements. Compare the payer, shares, and currency facts for each expense, then compare balances per member. Repeat and interrupt the import to demonstrate recovery without duplicates. Verify that local ownership fields grant no server access.

## M8 — Demonstrate recovery and promote a release

**Proposal.** Define acceptable data loss and recovery time for the deployment. Rehearse database restoration and application rollback separately before promoting the shared application to a supported release.

**Rationale.** A usable backup must restore explainable financial records. An application rollback has a different obligation: the previous application version must safely handle data already accepted by the newer version, or the release needs a tested alternative recovery procedure.

**Question for reviewers.** Which proposed schema change would first make a direct application rollback unsafe? How would you sequence that change so a failed deployment remains recoverable?

**Exit evidence.** Restore a backup into a separate database and verify a known group’s expenses, shares, settlements, and balances. In a second rehearsal, deploy an upgrade, create a new expense, roll back the application, and read that expense successfully. Record the versions, elapsed recovery time, and observed data loss against the agreed limits.

## How review decisions will be recorded

A milestone number identifies work. A Git tag identifies a released product snapshot. An HTTP contract version identifies compatibility for API clients. The verified frontend tag is `v1.0-frontend`. **`v2.0-full-stack` is a proposed future release name.** The HTTP versioning policy remains open until M4 defines the first client contract.

For feedback that changes the design, I would record **the scenario the reviewer identified, the decision taken, and the evidence that will test it**. A test can substantiate an invariant; a pull request can preserve the reasoning; a deployed demo can demonstrate behavior across devices. The strongest review outcome would be a concrete failure case that changes either the architecture or the order in which it becomes safe to release.
