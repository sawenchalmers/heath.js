# User testing

Sessions where people use Heath, as opposed to the assistant's own checks in [`docs/audits/`](../audits/).

## What goes here

- **The feedback template**, versioned: [`heath-user-feedback-template-v1.xlsx`](heath-user-feedback-template-v1.xlsx). A change to it makes a new version (v2, …); earlier versions stay.
- **One folder per test round**, e.g. [`2026-12-test-batch-1/`](2026-12-test-batch-1/), with a README saying which template version was used and how the round was run, and, after the round, an anonymised summary of the findings.
- **Never** the filled-in templates, recordings or notes with names: they hold personal data and stay outside the repository. Testers return their file renamed as `heath-user-feedback-template-v1-[INITIALS].xlsx`.

## The template

- **Start here:** how to fill it in, when to write a row, and the tester's setup (laptop, browser, screen, mouse or trackpad).
- **Log:** the exercise step by step in the tester's own words (could Heath do it, what was used instead), and everything noticed along the way, by type (frustration, missing feature, bug, confusing, positive, idea) and how much it held them back.
- **Overall:** eleven closing questions, two of them with a rating from 1 to 6 and one with a choice.

## Analysis

Findings from the log, the closing questions and the observation sessions are coded with the **UX and PX thematic groupings** of Säwén et al. (in preparation): user experience covers the individual interactions with the interface, practitioner experience the tool's place in the relational context of design practice. [UXH-GEDAPP](#references) (Quiñones et al., 2024) is kept for a separate expert review of Heath, which would go in `docs/audits/`.

How the closing questions relate to the two frameworks and to the interview guide developed by Malakhatka et al. (2025) and used in Säwén et al. A dash means no real overlap.

| # | Question | UXH-GEDAPP | Interview guide | UX grouping | PX grouping |
|---|---|---|---|---|---|
| 1 | First impression | H4 Aesthetic and innovative design; H3 System efficiency | Visual and interface design (visual clarity) | Interaction and clarity | – |
| 2 | What worked well? | Any (open) | Value and usefulness | Any | Any |
| 3 | Most frustrating? | H3 System efficiency; H2 Optimization (cognitive load); H8 Error management | Interaction and usability (task flow) | Interaction and clarity; Time efficiency | Any |
| 4 | Looked for and didn't find | H1 Adaptability of information; H5 Flexibility of use | Content and information design (relevance) | Adaptable workflow | Software ecologies; Data structuring; Ontological constraints; Evaluative practices |
| 5 | Text size and readability | H4 Aesthetic and innovative design | Visual and interface design (visual clarity, colours and contrasts) | User adaptation | Communicative practices (loosely) |
| 6 | Study time, acceptable wait | H3 System efficiency | Interaction and usability (task flow) | Time efficiency; Interactivity of interface | – |
| 7 | Lost work | H8 Error management | – | Interaction and clarity (state of the model); Guidance and support (errors) | – |
| 8 | Usefulness for the course (1–6) | Attributes "useful, valuable" of H2, H6 | Value and usefulness (decision support, role adaptation) | – | Evaluative practices |
| 9 | Could you find help? | H9 Help and documentation | Interaction and usability (help and guidance) | Guidance and support | Organisational learning (novice vs expert) |
| 10 | Comparing alternatives (1–6) | H6 Multiplicity of results; H7 Results selection | Interaction and usability (task flow); Value and usefulness (decision support) | – | Evaluative practices (comparing alternatives, parametric analysis) |
| 11 | Anything else? | Any | Closing open feedback | Any | Any |

Not covered by the questions, and left to the log and the observations: UXH-GEDAPP's H5 Flexibility of use (only partly, through question 4 and the setup questions); the interview guide's contextualisation, consistency, navigation and confidence; UX's localisation; PX's communicative practices beyond readability.

## References

- Malakhatka, E., Abouebeid, S., Eleftheriou, O. et al. (2025). "Digital Twin for Positive Energy Districts: A Web-Based Viewer for Scenario Simulation of the mixed-use area Jättesten, Gothenburg". In: *Proceedings of Digital Frontiers in Buildings and Infrastructure International Conference Series*, pp. 224–237.
- Quiñones, D., Ojeda, C., Herrera, R. F. and Rojas, L. F. (2024). "UXH-GEDAPP: A set of user experience heuristics for evaluating generative design applications". *Information and Software Technology* 168, 107408. DOI: [10.1016/j.infsof.2024.107408](https://doi.org/10.1016/j.infsof.2024.107408).
- Säwén, T., Malakhatka, E., Wiberg, M., Sasic Kalagasidis, A. and Hollberg, A. (in preparation). "From User Experience to Practitioner Experience to Analyse the Usefulness of Building Sustainability Assessment Tools".

The papers themselves are kept locally in `docs/references/`, which is not committed.
