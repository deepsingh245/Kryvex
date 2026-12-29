import { detectLoginForms, fieldsOf, type LoginForm } from "../formDetection";
import { detection } from "./dom";

/**
 * The form as it is on the page now. Sites rebuild forms, or slide the next
 * step into the place of the one before. If the known fields are gone, the
 * only suitable form left is meant; with several, or none, there is no answer.
 */
export function currentForm(
  known: LoginForm,
  suits: (form: LoginForm) => boolean = () => true,
  forms: LoginForm[] = detectLoginForms(document, detection),
): LoginForm | null {
  const fields = fieldsOf(known);
  const same = forms.find((form) =>
    fieldsOf(form).some((field) => fields.includes(field)),
  );
  if (same) return suits(same) ? same : null;
  const suitable = forms.filter(suits);
  return suitable.length === 1 ? suitable[0]! : null;
}
