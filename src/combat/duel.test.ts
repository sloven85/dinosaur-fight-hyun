import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { CHARACTERS } from '../data';
import { AIController } from '../ai/AIController';
import { emptyAssets } from '../rendering/CharacterAssets';
import { Match } from './Match';
import { NULL_INPUT } from './Fighter';
import { quickLight } from './duel';
import { GRAB_CATCH, GRABS, throwFrame } from './grabs';

const rigs = new Map(CHARACTERS.map(({ id }) => [id, { ...emptyAssets(id),
  rig: JSON.parse(readFileSync(`public/assets/characters/${id}/rig.json`, 'utf8')) }]));
const dt = 1 / 60;
function duel(a = 'tyrannosaurus', b = 'triceratops', side = 1, gap = 0) {
  const m = new Match('versus', [a, b], [rigs.get(a)!, rigs.get(b)!], { duel: true, impactTiming: true });
  m.phase = 'fight';
  const half = (m.p1.hurtFront + m.p2.hurtFront + gap) / 2;
  m.p1.x = 960 - side * half;
  m.p2.x = 960 + side * half;
  m.p1.facing = side > 0 ? 1 : -1;
  m.p2.facing = side > 0 ? -1 : 1;
  return m;
}
const press = (key: string, guard = false) => ({
  isPressed: (p: number, k: string) => !p && key === k,
  isHeld: (p: number, k: string) => guard && p === 1 && k === 'right',
});

function controller(m: Match, player = 0, guard = false) {
  let last: string[] = [];
  return (...keys: string[]) => {
    m.step({ isHeld: (p,k) => p === player ? keys.includes(k) : guard && k === 'down',
      isPressed: (p,k) => p === player && keys.includes(k) && !last.includes(k) }, dt);
    last = keys;
  };
}

it.each(CHARACTERS.map(c => c.id))('%s: 양쪽 플레이어·방향별 공통기 판정과 회복', id => {
  for (const side of [1,-1]) for (const player of [0,1]) {
    const dir = player ? -side : side;
    const front = dir === 1 ? 'right' : 'left', back = dir === 1 ? 'left' : 'right';
    for (const move of ['smash','grab','rush','rise','dash','back']) {
      const m = duel(id, id, side, move === 'dash' ? 200 : 0);
      const tick = controller(m, player, move === 'grab');
      const a = m.fighters[player], d = m.fighters[1-player];
      const before = a.x;
      if (move === 'grab') tick('down','heavy','light');
      if (move === 'smash') { tick('heavy'); tick('heavy','light'); }
      if (move === 'rise') {
        tick('down'); tick('down',front); tick(front); tick(front,'up'); tick('up'); tick('up','heavy');
        expect(a.onGround).toBe(true);
      }
      if (move === 'rush' || move === 'dash' || move === 'back') {
        const key = move === 'back' ? back : front;
        tick(key); tick(); tick(key);
        expect(a.dashFrames).toBeGreaterThan(0);
        expect(a.dashForward).toBe(move !== 'back');
        if (move !== 'rush') {
          for (let i=0;i<20;i++) tick();
          expect((a.x-before)*dir*(move==='back'?-1:1)).toBeGreaterThan(40);
          continue;
        }
        tick('light');
      }
      expect(a.attack?.move.id).toBe(move);
      let held = false, high = 0;
      for (let i=0;i<170;i++) {
        tick(); held ||= d.heldBy === a; high = Math.min(high, d.y);
      }
      expect(held).toBe(move === 'grab');
      expect(high < -180).toBe(move === 'rise' || move === 'grab' && id === 'pteranodon');
      expect(d.health, move).toBeLessThan(d.maxHealth);
      expect([a.state,d.state]).toEqual(['idle',move === 'grab' ? 'crouch' : 'idle']);
    }
  }
});

it('잡기 단추: 혼자 눌러도 잡고, 조금 일찍 눌러도 움직일 수 있을 때 나간다', () => {
  for (const player of [0,1]) {
    const m = duel(), tick = controller(m, player);
    tick('grab');
    expect(m.fighters[player].attack?.move.id).toBe('grab');
    let held = false;
    for (let i=0;i<60;i++) { tick('grab'); held ||= m.fighters[1-player].heldBy === m.fighters[player]; }
    expect(held).toBe(true);
    expect(m.fighters[1-player].health).toBeLessThan(m.fighters[1-player].maxHealth);
  }
  const m = duel(undefined, undefined, 1, 400), tick = controller(m);
  tick('light');
  const total = m.p1.attack!.move.script!.frames;
  while (m.p1.attack!.frame < total - 5) tick();
  tick('grab');
  expect(m.p1.attack?.move.id).not.toBe('grab');
  for (let i=0;i<8;i++) tick();
  expect(m.p1.attack?.move.id).toBe('grab');
});

it.each(CHARACTERS.map(c => c.id))('%s 잡기: 정해진 만큼 붙잡았다가 한 번 던지고, 등 뒤가 막히면 앞으로 던진다', id => {
  for (const side of [1,-1]) for (const player of [0,1]) for (const wall of [false,true]) {
    const m = duel(id, 'carnotaurus', side), tick = controller(m, player);
    const a = m.fighters[player], d = m.fighters[1-player], dir = a.facing;
    if (wall) { const move = (dir === 1 ? 60 + a.bodyFront : 1860 - a.bodyFront) - a.x; a.x += move; d.x += move; }
    const health = d.maxHealth;
    const style = GRABS[a.data.id];
    let held = 0, damage = 0, crushed = 0, thuds = 0, last = d.health;
    tick('grab');
    for (let i=0;i<170;i++) {
      tick(); if (d.heldBy === a) held++;
      if (d.health < last) { if (d.heldBy === a) crushed++; else { damage++; expect(d.thrown).toBe(true); } last = d.health; }
      thuds += m.consumeEvents().filter(e => e.fx === 'shake').length;
    }
    // 붙잡은 동안 찌르는 공룡은 한 번에 2틱씩 멈칫한다.
    const crush = style.crush?.length ?? 0;
    expect(held).toBe(throwFrame(style) - GRAB_CATCH + crush * 2);
    expect([damage, crushed]).toEqual([1, crush]);
    expect(d.health).toBeLessThan(health);
    // 밀고 가는 카르노는 덩치 큰 상대면 가운데에서도 벽에 닿을 수 있다.
    const shakes = style.thuds.length + (style.quake ? 1 : 0);
    expect(style.wall ? [shakes, shakes + 1] : [shakes]).toContain(thuds);
    expect(Math.sign(d.x - a.x) === dir, `${side} ${player} ${wall}`).toBe(!style.over || wall);
    expect([a.state, d.state, a.y, d.y]).toEqual(['idle','idle',0,0]);
  }
});

it('헛잡기와 버튼 유지: 다른 공격으로 바뀌거나 재발동하지 않는다', () => {
  const m = duel(undefined, undefined, 1, 200), tick = controller(m);
  for (let i=0;i<65;i++) {
    tick('down','heavy','light');
    if (i===10) expect(m.p1.recovering).toBe(true);
  }
  expect(m.p1.state).toBe('crouch');
  expect(m.p2.health).toBe(m.p2.maxHealth);
});

it('일반 점프는 즉시, 반바퀴 중 강을 생략하면 점프 복원', () => {
  for (const prefix of [false,true]) {
    const m = duel(), tick = controller(m);
    if (prefix) { tick('down'); tick('down','right'); tick('right'); tick('up','right'); }
    tick('up');
    expect(m.p1.onGround).toBe(prefix);
    for (let i=0;i<9;i++) tick('up');
    expect(m.p1.state).toBe('jump');
  }
});

const throwKeys = ['down','light','heavy'];
function exchange(m: Match, seat: number) {
  let prev: string[][] = [[],[]];
  return (a:string[]=[], b:string[]=[]) => {
    const keys=seat ? [b,a] : [a,b];
    m.step({isHeld:(i,k)=>keys[i].includes(k),isPressed:(i,k)=>keys[i].includes(k)&&!prev[i].includes(k)},dt);
    prev=keys;
  };
}

it.each([0,1])('잡기 %i: 같은 프레임 선제타·점프 후 강타·동시 잡기', seat => {
  for (const side of [1,-1]) for (const reply of ['strike','jump','clash']) {
    const m=duel('tyrannosaurus','tyrannosaurus',side), tick=exchange(m,seat);
    const a=m.fighters[seat], b=m.fighters[1-seat];
    a.invulnFrames=20;
    tick(throwKeys,reply==='jump'?['up']:reply==='clash'?throwKeys:[]);
    expect(a.invulnFrames).toBe(0);
    tick([],reply==='strike'?['light']:[]);
    for(let j=0;j<8;j++) tick();
    expect(b.heldBy).toBeNull();
    if(reply==='strike') expect(a.health).toBeLessThan(a.maxHealth);
    if(reply==='clash') expect(a.recovering && b.recovering).toBe(true);
    if(reply==='jump') {
      for(let j=0;!b.onGround && j<55;j++) tick();
      expect(a.recovering).toBe(true);
      tick([],['heavy','light']);
      for(let j=0;j<11;j++) tick();
      expect(a.health).toBeLessThan(a.maxHealth);
    }
  }
});

it.each([0,1])('잡기 %i: 가드 경직·기상 직후 보호와 구석 탈출', seat => {
  for(const side of [1,-1]) for(const state of ['guard','post','wake','corner']) {
    const m=duel('tyrannosaurus','tyrannosaurus',side), tick=exchange(m,seat);
    const a=m.fighters[seat], b=m.fighters[1-seat];
    if(state==='corner') {
      b.x=a.facing*3000; b.clampToArena(); a.x=b.x-a.facing*640;
      tick(throwKeys,['down']);
      for(let j=0;j<100 && !b.throwGrace;j++) tick([a.facing===1?'right':'left']);
      expect(b.health).toBeLessThan(b.maxHealth);
      expect(b.throwGrace).toBe(13);
      expect(Math.abs(a.x-b.x)).toBeLessThan(a.hurtFront+b.hurtFront+46);
    } else {
      if(state==='wake') b.knockDown(1); else b.guardRecoil(state==='post'?1:12);
      tick();
    }
    tick(throwKeys,['down']);
    for(let j=0;j<8;j++) tick([],['down']);
    expect(b.heldBy,state).toBeNull();
    expect(a.recovering).toBe(true);
    expect(b.invulnFrames).toBe(0);
    for(let j=0;j<60;j++) tick([],['down']);
    tick(throwKeys,['down']);
    for(let j=0;j<6;j++) tick([],['down']);
    expect(b.heldBy===a).toBe(true);
  }
});

it('보통 CPU는 굳힌 가드를 잡되 경직 중에는 잡지 않는다',()=>{
  for(const guard of [false,true]) {
    const m=duel(); controller(m)('down');
    if(guard) m.p1.guardRecoil(6);
    const cpu=new AIController(1,{difficulty:'normal',random:()=>0});
    cpu.decide(m.p2,m.p1);
    expect(cpu.isPressed(1,'light') && cpu.isPressed(1,'heavy') && cpu.isHeld(1,'down')).toBe(!guard);
  }
});

it('아래 강공격과 연속 방향 전환은 새 기술이 아니다', () => {
  const m = duel(), tick = controller(m);
  tick('left'); tick('right'); tick('left'); tick('down','heavy');
  expect(m.p1.attack?.move).toBe(m.p1.moves.heavy);
  expect(m.p1.attack?.frame).toBe(0);
});

it.each(CHARACTERS.map(c => c.id))('%s: 양방향 근접 약공격은 12종 모두에 닿는다', id => {
  for (const other of CHARACTERS) for (const side of [1, -1]) {
    const m = duel(id, other.id, side);
    const box = m.p2.hurtbox();
    expect(side === 1 ? box.left : box.right).toBe(m.p2.x - side * m.p2.hurtFront);
    const light = quickLight(m.p1.moves.light);
    expect(light.script!.hits!.map(h => h.to - h.from)).toEqual(m.p1.moves.light.script!.hits!.map(h => h.to - h.from));
    m.step(press('light'), dt);
    for (let i = 0; i < light.startupFrames - 1; i++) m.step(NULL_INPUT, dt);
    expect(m.p2.health).toBe(m.p2.maxHealth);
    for (let i = 0; i < light.activeFrames; i++) m.step(NULL_INPUT, dt);
    expect(m.p2.health, `${id} vs ${other.id} ${side}`).toBeLessThan(m.p2.maxHealth);
  }
});

it.each(['hit', 'guard', 'miss'])('%s: 명중 때만 멈춤 중 강공격 연계', mode => {
  const m = duel(undefined, undefined, 1, mode === 'miss' ? 340 : 0);
  const guard = mode === 'guard';
  // 딱 막기가 아닌 보통 막기가 되도록 미리 막고 있는다.
  if (guard) for (let i = 0; i < 12; i++) m.step(press('', true), dt);
  if (guard) m.p2.x = m.p1.x + (m as unknown as { minGap: number }).minGap;
  for (let i = 0; i <= 4; i++) m.step(press(i === 0 ? 'light' : '', guard), dt);
  expect(m.p1.hitstopFrames).toBe(mode === 'hit' ? 5 : guard ? 3 : 0);
  m.step(press('heavy', guard), dt);
  for (let i = 0; i < 5; i++) m.step(press('', guard), dt);
  expect(m.p1.attack?.move.kind).toBe(mode === 'hit' ? 'heavy' : 'light');
  for (let i = 0; i < 200; i++) m.step(NULL_INPUT, dt);
  expect(m.p1.holding).toBeNull();
  expect(m.p2.heldBy).toBeNull();
  expect(m.p1.state).toBe('idle');
});

it('동시 약공격은 1P 우선이 아니라 양쪽 모두 명중한다', () => {
  const m = duel('tyrannosaurus', 'tyrannosaurus');
  m.step({ ...NULL_INPUT, isPressed: (_, k) => k === 'light' }, dt);
  for (let i = 0; i < 4; i++) m.step(NULL_INPUT, dt);
  expect(m.p1.health).toBeLessThan(m.p1.maxHealth);
  expect(m.p1.health).toBe(m.p2.health);
  expect(m.p1.attack).toBeNull();
  expect(m.p2.attack).toBeNull();
});

it('약공격 반격은 회복 중에 맞고 4틱의 추가 경직을 준다', () => {
  const m = duel('velociraptor', 'brachiosaurus');
  m.p2.step({ ...NULL_INPUT, isPressed: (_, k) => k === 'light' }, dt);
  m.p2.attack!.frame = 15;
  expect(m.p2.recovering).toBe(true);
  m.step(press('light'), dt);
  for (let i = 0; i < 4; i++) m.step(NULL_INPUT, dt);
  expect(m.p1.punishFrames).toBe(32);
  expect(m.p2.hitstunFrames).toBe(20);
});

it('회복 직전 점프 예약은 한 번만 소비한다', () => {
  const m = duel();
  m.p1.state = 'guard'; m.p1.guardFrames = 3;
  m.step(press('up'), dt);
  for (let i = 0; i < 3; i++) m.step(NULL_INPUT, dt);
  expect(m.p1.state).toBe('jump');
  for (let i = 0; i < 50; i++) m.step(NULL_INPUT, dt);
  expect(m.p1.state).toBe('idle');
});

it('보통 CPU는 회복 빈틈을 약공격으로 노리고, 쉬움은 기존 방어를 유지한다', () => {
  const m = duel();
  m.step(press('light'), dt);
  m.p1.attack!.frame = 15;
  for (const difficulty of ['easy', 'normal'] as const) {
    const cpu = new AIController(1, { difficulty, random: () => 0 });
    cpu.decide(m.p2, m.p1);
    expect(cpu.isPressed(1, 'light')).toBe(difficulty === 'normal');
  }
});

it('특수기는 게이지가 가득 찼을 때만 명중 연계로 소비한다', () => {
  for (const meter of [0, 100]) {
    const m = duel();
    m.p1.meter = meter;
    m.step(press('light'), dt);
    for (let i = 0; i < 4; i++) m.step(NULL_INPUT, dt);
    m.step(press('special'), dt);
    for (let i = 0; i < 5; i++) m.step(NULL_INPUT, dt);
    expect(m.p1.attack?.move.kind).toBe(meter ? 'special' : 'light');
    if (meter) expect(m.p1.meter).toBe(0);
  }
});

it.each([1, -1])('넘어진 상대 몸속에 멈춰 서면 튕기지 않고 조금씩 벌어진다 (방향 %s)', side => {
  const m = duel('velociraptor', 'triceratops', side);
  const [a, b] = m.fighters;
  b.x = a.x + side * 40;
  b.state = 'fallen'; b.fallenFrames = 60;
  let before = Math.abs(a.x - b.x);
  for (let i = 0; i < 40; i++) {
    m.step(NULL_INPUT, dt);
    const gap = Math.abs(a.x - b.x);
    expect(gap).toBeGreaterThanOrEqual(before);
    expect(gap - before).toBeLessThanOrEqual(18.01);
    before = gap;
  }
  expect(Math.sign(b.x - a.x)).toBe(side);
  expect(before).toBeGreaterThan(200);
});

it('넘어진 상대 위로 걸어 지나갈 수 있다', () => {
  const m = duel('velociraptor', 'triceratops');
  const [a, b] = m.fighters;
  for (let i = 0; i < 160; i++) {
    b.state = 'fallen'; b.fallenFrames = 60;
    m.step({ isHeld: (p, k) => p === 0 && k === 'right', isPressed: () => false }, dt);
  }
  expect(a.x).toBeGreaterThan(b.x);
});
