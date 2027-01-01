import { tr } from '../i18n';

export interface AskField { label: string; value: string; max: number }

/**
 * 글자를 적는 작은 창. 그림 화면에는 글자를 칠 수 없어 진짜 입력 칸을 위에 띄운다.
 * 적는 동안 누른 키는 게임으로 가지 않는다.
 */
export class AskForm {
  private readonly root = document.createElement('form');
  private readonly inputs: HTMLInputElement[];

  constructor(heading: string, fields: readonly AskField[], ok: string, onOk: (values: string[]) => void, onCancel: () => void, focus: boolean) {
    this.root.className = 'ask';
    const title = document.createElement('strong');
    title.textContent = tr(heading);
    this.root.append(title);
    this.inputs = fields.map((field) => {
      const label = document.createElement('label'), input = document.createElement('input');
      label.textContent = tr(field.label);
      Object.assign(input, { type: 'text', value: field.value, maxLength: field.max, autocomplete: 'off', spellcheck: false, enterKeyHint: 'done' });
      label.append(input);
      this.root.append(label);
      return input;
    });
    const row = document.createElement('div'), yes = document.createElement('button'), no = document.createElement('button');
    yes.textContent = tr(ok);
    no.textContent = tr('뒤로');
    no.type = 'button';
    no.onclick = onCancel;
    row.append(no, yes);
    this.root.append(row);
    this.root.addEventListener('submit', (e) => { e.preventDefault(); onOk(this.inputs.map((input) => input.value)); });
    let fresh = true;
    this.root.addEventListener('keyup', () => { fresh = false; });
    this.root.addEventListener('keydown', (e) => {
      e.stopPropagation();
      // 이 창을 연 키를 아직 누르고 있으면 그 글자가 이어서 적히지 않게 한다.
      if (e.repeat && fresh) e.preventDefault();
      else fresh = false;
      if (e.key === 'Escape') onCancel();
    });
    document.body.append(this.root);
    if (focus) { this.inputs[0].focus(); this.inputs[0].select(); }
  }

  submit(): void { this.root.requestSubmit(); }

  close(): void { this.root.remove(); }
}
