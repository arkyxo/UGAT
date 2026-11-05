# Hackathon Demo Guide

## Demo objective

Show that UGAT distinguishes a recurring public-service problem from a high volume of unrelated or non-recurring reports, and that every flag can be inspected through source evidence.

## Suggested 3–5 minute flow

1. **Introduce the problem**
   “A ticket being marked resolved does not always mean the problem stopped.”

2. **Show the dashboard**
   Point out the dataset label and a small number of meaningful metrics.

3. **Open the flooding issue**
   Show multiple descriptions grouped as one candidate issue.

4. **Show the timeline**
   Identify the earlier resolved report and the later report submitted after it.

5. **Show the explanation**
   Point to the source report IDs and dates behind the flag.

6. **Show a negative example**
   Explain that a location with many reports is not flagged if there is no return-after-resolution evidence.

7. **Ask the assistant**
   “Which problems keep coming back?” Show the answer and its evidence references.

8. **Close with the value**
   UGAT helps LGU personnel see patterns that may be hidden across separate report records. Staff remain responsible for investigation and decisions.

## Demo integrity checklist

- [ ] Dataset is synthetic or authorized.
- [ ] Synthetic records are visibly labeled.
- [ ] Dates and report counts in the UI match the dataset.
- [ ] The negative example does not satisfy recurrence criteria.
- [ ] Assistant output is grounded in visible records.
- [ ] No unsupported root-cause claim is made.
- [ ] Network/API failures have a safe fallback or are disclosed.
- [ ] The team can explain what is implemented versus simulated.

## Known demo caveat

A polished walkthrough or prototype is not proof of production readiness. Clearly disclose any mocked data, precomputed AI output, simulated import, or non-functional control.
