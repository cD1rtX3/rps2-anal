const ONCE = {once: true};

//#region Navigation

let was_click = false;
document.addEventListener('pointerdown', () => {was_click = true;});
document.addEventListener('keydown', () => {was_click = false;});
document.addEventListener('keyup', () => {was_click = false;});

document.getElementById('to-moves').addEventListener('click', (e) => {
	e.currentTarget.blur();
	document.getElementById('moves')
		.getElementsByTagName('button')
		.item(0)
		?.focus();
});

//#endregion
//#region Setup

/** @param {Event} e */
const preventDefault = (e) => e.preventDefault();
document.getElementById('board').addEventListener(
	'contextmenu',
	preventDefault
);

const ROCK = 1;
const PAPER = 2;
const SCISSORS = 3;
const BLUE = 0;
const RED = 4;

/** @param {number} n */
const getSquareName = (n) => String.fromCharCode(
	// 97 is 'a', and 49 is '1'.
	97 + n % 9,
	49 + Math.floor(n / 9)
);

/** @param {string} name */
const getNamedSquare = (name) => (
	// 538 is 9 * '1' + 'a'.
	name.charCodeAt(0) + 9 * name.charCodeAt(1) - 538
);

const getStartpos = () => new Int8Array(JSON.parse('[ \
	0, 0, 0, 0, 0, 0, 0, 0, 0, \
	0, 0, 0, 1, 2, 0, 0, 0, 0, \
	0, 0, 1, 2, 3, 0, 0, 0, 0, \
	0, 1, 2, 3, 0, 0, 0, 0, 0, \
	0, 2, 3, 0, 0, 0, 7, 6, 0, \
	0, 0, 0, 0, 0, 7, 6, 5, 0, \
	0, 0, 0, 0, 7, 6, 5, 0, 0, \
	0, 0, 0, 0, 6, 5, 0, 0, 0, \
	0, 0, 0, 0, 0, 0, 0, 0, 0 \
]'));
/** The current pieces on the board, by row (*y*), then by column (*x*). */
let board = getStartpos();
let red_to_move = false;
let current_fullmove = 1;
let rule50 = 0;
/** @type {number=} */
let adjudication;
const DEFAULT_EMPTY_TREE_JSON = '{ \
	"0": [{ \
		"depth": 0, \
		"fen": "9/3RP4/2RPS4/1RPS5/1PS3sp1/5spr1/4spr2/4pr3/9 b 0 1", \
		"from_idx": 0, \
		"rule50": 0 \
	}] \
}';
// TODO: add useful @type
/**
 * @type {Object}
 *
 * I give up bruh. Read the codebase or smth idk
 */
let move_history = JSON.parse(DEFAULT_EMPTY_TREE_JSON);
let chapters = [move_history];
/** The ID of the variation we are in. */
let current_variation_id = '0';
/** @type {Object[]} A reference to the variation we are in. */
let current_variation = move_history[current_variation_id];
/** The index of the previous move in the current variation. */
let current_history_idx = 0;

let id_buffer = 0n;
const getNextID = () => String(++id_buffer);

const piece_letters = [undefined, 'R', 'P', 'S', undefined, 'r', 'p', 's'];
const getFen = () => {
	let board_string = '';
	// upside-down because henhen sucks
	for (let y = 0; y < 9; y++) {
		let empties = 0;
		for (let x = 0; x < 9; x++) {
			const piece = board[9 * y + x];
			if (!piece) {
				empties++;
				continue;
			}
			if (empties) {
				board_string += String(empties);
				empties = 0;
			}
			board_string += piece_letters[piece];
		}
		if (empties) {
			board_string += String(empties);
		}
		if (y < 8) {
			board_string += '/';
		}
	}
	// screw you henhen
	return board_string
		+ ` ${red_to_move ? 'r' : 'b'} ${rule50} ${current_fullmove}`;
};
/**
 * @param {string} fen_board
 * @param {Int8Array} board_out
 */
const parseFenBoard = (fen_board, board_out) => {
	const fen_rows = fen_board.split('/');
	if (fen_rows.length !== 9) {
		return false;
	}
	for (const i in fen_rows) {
		const fen_row = fen_rows[i];
		const N = fen_row.length;
		if (N > 9) {
			return false;
		}
		const row = new Int8Array(board_out.buffer, 9 * parseInt(i), 9);
		let was_gap = false;
		let pos = 0;
		for (let j = 0; j < N; j++) {
			if (pos >= 9) {
				return false;
			}
			const c = fen_row.charCodeAt(j);
			if (49 <= c && c <= 57) {
				if (was_gap) {
					return false;
				}
				const next_pos = pos + c - 48;
				if (next_pos > 9) {
					return false;
				}
				was_gap = true;
				row.fill(0, pos, next_pos);
				pos = next_pos;
				continue;
			}
			was_gap = false;
			switch (c) {
				default:
					return false;
				case 82:
					row[pos] = BLUE|ROCK;
					break;
				case 80:
					row[pos] = BLUE|PAPER;
					break;
				case 83:
					row[pos] = BLUE|SCISSORS;
					break;
				case 114:
					row[pos] = RED|ROCK;
					break;
				case 112:
					row[pos] = RED|PAPER;
					break;
				case 115:
					row[pos] = RED|SCISSORS;
			}
			pos++;
		}
		if (pos !== 9) {
			return false;
		}
	}
	return true;
};
const re_int = /^[+-]?[0-9]+$/;
/** @param {string} fen */
window.loadFen = (fen) => {
	const tokens = fen.split(' ');
	if (tokens.length < 2 || tokens.length > 4 || tokens[1].length !== 1) {
		return false;
	}

	const parsed_board = new Int8Array(81);
	if (!parseFenBoard(tokens[0], parsed_board)) {
		return false;
	}

	/** @type {boolean=} */
	let parsed_red_to_move;
	switch (tokens[1].charCodeAt(0)) {
		default:
			return false;
		case 98:
			parsed_red_to_move = false;
			break;
		case 114:
			parsed_red_to_move = true;
	}

	let parsed_rule50 = 0;
	if (tokens.length >= 3 && tokens[2].match(re_int)) {
		const value = parseInt(tokens[2]);
		if (0 <= value && value <= 200) {
			parsed_rule50 = value;
		}
	}

	let parsed_fullmove = 1;
	if (tokens.length >= 4 && tokens[3].match(re_int)) {
		const value = parseInt(tokens[3]);
		if (0 <= value && value <= 1901) {
			parsed_fullmove = value || 1;
		}
	}

	board = parsed_board;
	red_to_move = parsed_red_to_move;
	current_fullmove = parsed_fullmove;
	rule50 = parsed_rule50;

	for (const i in move_history) {
		delete move_history[i];
	}
	Object.assign(move_history, {
		'0': [{
			depth: 0,
			// We want to make sure the included FEN has all the fields.
			fen: `${tokens[0]} ${tokens[1]} ${parsed_rule50} ${parsed_fullmove}`,
			from_idx: 2 * (current_fullmove - 1) + Number(red_to_move),
			rule50: parsed_rule50,
		}]
	});
	current_variation_id = '0';
	current_variation = move_history[current_variation_id];
	current_history_idx = 0;
	printMoves();
	navigateToMove('0', 0, true);
	return true;
};

/** @param {number} idx */
const loadChapter = (idx) => {
	move_history = chapters[idx];
	current_variation_id = '0';
	current_variation = move_history[current_variation_id];
	current_history_idx = 0;

	/**
	 * @type {{fen: string, from_idx: number, rule50: number, adjudication: number=}}
	 */
	const current = current_variation[0];
	parseFenBoard(current.fen.slice(0, current.fen.indexOf(' ')), board);
	red_to_move = !!(current.from_idx & 1);
	current_fullmove = 1 + (current.from_idx >> 1);
	rule50 = current.rule50;
	adjudication = current.adjudication;

	printMoves();
	navigateToMove('0', 0, true);
};

const setSide = () => {
	if (adjudication !== undefined) {
		for (const el of document.getElementsByClassName('stick')) {
			el.style.cssText = 'display: none;';
		}
		for (const el of document.getElementsByClassName('piece')) {
			el.setAttribute('disabled', 'disabled');
		}
		if (adjudication === 1) {
			document.getElementById('a1').innerHTML += '<span class="blue crown"></span>';
		} else if (adjudication === 0) {
			document.getElementById('a1').innerHTML
				+= '<span class="blue crown dove"></span>';
			document.getElementById('i9').innerHTML
				+= '<span class="red crown dove"></span>';
		} else if (adjudication === -1) {
			document.getElementById('i9').innerHTML += '<span class="red crown"></span>';
		}
		return;
	}
	const to_move = red_to_move ? 'red ' : 'blue ';
	const opponent = red_to_move ? 'blue ' : 'red ';
	document.getElementsByClassName(opponent + 'stick').item(0).style.cssText
		= 'display: none;';
	if (board[red_to_move ? 80 : 0]) {
		document.getElementsByClassName(to_move + 'stick')
			.item(0).style.cssText = 'pointer-events: none;';
	} else {
		document.getElementsByClassName(to_move + 'stick')
			.item(0).removeAttribute('style');
	}
	for (const el of document.getElementsByClassName(to_move + 'piece')) {
		el.removeAttribute('disabled');
	}
	for (const el of document.getElementsByClassName(opponent + 'piece')) {
		el.setAttribute('disabled', 'disabled');
	}
}
const board_element = document.getElementById('board');
/** @type {HTMLElement=} */
let active_piece = undefined;
let drag_origin_x = 0;
let drag_origin_y = 0;
/**
 * @type {{x: number=, y: number=, clicked: boolean=, element: HTMLElement=}}
 */
let active_square = {};

/** @param {MouseEvent} e */
const dragStart = (e) => {
	if (e.button !== 0) {
		return;
	}
	/** @type {HTMLElement} */
	const parent = e.currentTarget.parentElement;
	const origin = getNamedSquare(parent.id);
	if (!(board[origin] & 4) === red_to_move) {
		return;
	}
	if (active_square.element !== parent) {
		clearActiveSquare();
		active_square.x = origin % 9;
		active_square.y = Math.floor(origin / 9);
		drawLegals();
	}
	active_square.element = parent;
	active_square.element.setAttribute('active', 'active');
	e.currentTarget.setAttribute('active', 'active');
	drag_origin_x = e.pageX;
	drag_origin_y = e.pageY;
	active_piece = e.currentTarget;
	return dragPiece(e);
}
const piece_strings = [undefined, 'rock', 'paper', 'scissors'];
const setUpBoard = () => {
	let board_html = '';
	// The top of the board is the last row.
	for (let y = 9; y-- > 0;) {
		for (let x = 0; x < 9; x++) {
			const piece = board[9 * y + x];
			const cell_name = getSquareName(9 * y + x);
			board_html
				+= `<div class="cell" id="${cell_name}">`
					+ (
						piece !== 0
							? `<span class="${piece & 4 ? 'red' : 'blue'} piece"><svg viewBox="0 0 1 1">`
								+ '<use'
									+ ` href="./assets/webgoat/${piece_strings[piece & 3]}.svg#svg"`
									+ ' x="0" y="0" width="1" height="1"'
								+ '>'
							+ '</span>'
							: ''
					) + (
						x === 8
							? '<svg class="row coord" viewBox="0 0 1 1" aria-hidden="true">'
								+ `<text x="1" y="0">${cell_name[1]}</text>`
							+ '</svg>'
							: ''
					) + (
						y === 0
							? '<svg class="column coord" viewBox="0 0 1 1" aria-hidden="true">'
								+ `<text x="0" y="1">${cell_name[0]}</text>`
							+ '</svg>'
							: ''
					) + (
						x === 8 && y == 8 ? '<span class="red stick" title="Talking Stick"></span>' : ''
					) + (
						x === 0 && y == 0 ? '<span class="blue stick" title="Talking Stick"></span>' : ''
					)
				+ '</div>';
		}
	}
	board_element.innerHTML = board_html;
	for (const el of document.getElementsByClassName('cell')) {
		el.addEventListener('click', (e) => {
			if (e.button !== 0 || active_piece || !active_square.clicked) {
				return;
			}
			const target = getNamedSquare(el.id);
			const origin = 9 * active_square.y + active_square.x;
			if (origin === target) {
				return;
			}
			clearActiveSquare();
			movePiece(origin, target, false);
		});
	}
	for (const el of document.getElementsByClassName('piece')) {
		el.addEventListener('pointerdown', dragStart);
	}
	setSide();
};
setUpBoard();
setSide();

//#endregion
//#region Context menu

const cursor_anchor = document.getElementById('cursor-anchor');
/** @param {PointerEvent} e */
const updateCursorAnchor = (e) => {
	cursor_anchor.style.cssText
		= `left: ${e.clientX - 1}px; top: ${e.clientY - 1}px;`;
};

/** @type {{variation: Object[]=, variation_id: string=, idx: number=}} */
const sel_move = {};

/** @type {HTMLElement=} */
let current_ctxmenu;
const clearCurrentCtxmenu = () => {
	sel_move.variation = undefined;
	sel_move.variation_id = undefined;
	sel_move.idx = undefined;
	if (current_ctxmenu === undefined) {
		return;
	}
	current_ctxmenu.removeAttribute('style');
	current_ctxmenu = undefined;
};

const moves_ctxmenu = document.getElementById('moves-ctxmenu');
const m_force_var = document.getElementById('m-force-var');
const m_del       = document.getElementById('m-del');

const vmoves_ctxmenu = document.getElementById('vmoves-ctxmenu');
const vm_promote = document.getElementById('vm-promote');
const vm_to_main = document.getElementById('vm-to-main');
const vm_top     = document.getElementById('vm-top');
const vm_up      = document.getElementById('vm-up');
const vm_down    = document.getElementById('vm-down');
const vm_bottom  = document.getElementById('vm-bottom');
const vm_del     = document.getElementById('vm-del');

/**
 * @param {HTMLElement} menu
 * @return {(e: PointerEvent) => void}
 */
const menuCallback = (menu) => (e) => {
	if (!CSS.supports('position-anchor', '--cursor-anchor')) {
		return;
	}

	e.preventDefault();
	if (current_ctxmenu === menu) {
		clearCurrentCtxmenu();
		return;
	}
	clearCurrentCtxmenu();
	current_ctxmenu = menu;

	prepare_menu: do {
		if (menu !== moves_ctxmenu && menu !== vmoves_ctxmenu) {
			break prepare_menu;
		}
		(
			{[0]: sel_move.variation_id, [1]: sel_move.idx} = e.currentTarget.id.split(':')
		);
		sel_move.idx = Number(sel_move.idx);
		sel_move.variation = move_history[sel_move.variation_id];
		if (menu !== vmoves_ctxmenu) {
			break prepare_menu;
		}
		const header = sel_move.variation[0];
		if (header.depth < 2) {
			vm_to_main.style.cssText = 'display: none;';
		} else {
			vm_to_main.removeAttribute('style');
		}
		/** @type {[number, string][]} */
		const siblings = move_history[header.from][header.from_idx].variations;
		const sibling_count = siblings.length;
		if (sibling_count <= 1) {
			vm_top.style.cssText
				= vm_up.style.cssText
				= vm_down.style.cssText
				= vm_bottom.style.cssText
				= 'display: none;';
			break prepare_menu;
		}
		let sibling_idx = 0;
		for (; siblings[sibling_idx][1] !== sel_move.variation_id; sibling_idx++);
		if (sibling_idx <= 1) {
			vm_top.style.cssText = 'display: none;';
		} else {
			vm_top.removeAttribute('style');
		}
		if (sibling_idx == 0) {
			vm_up.style.cssText = 'display: none;';
		} else {
			vm_up.removeAttribute('style');
		}
		if (sibling_idx == sibling_count - 1) {
			vm_down.style.cssText = 'display: none;';
		} else {
			vm_down.removeAttribute('style');
		}
		if (sibling_idx >= sibling_count - 2) {
			vm_bottom.style.cssText = 'display: none;';
		} else {
			vm_bottom.removeAttribute('style');
		}
	} while (false);

	updateCursorAnchor(e);
	// Move the menu so it's next when navigating with Tab.
	e.currentTarget.after(menu);
	menu.style.cssText = 'display: block;';
};
/** @param {Event} e */
const stopPropagation = (e) => e.stopPropagation();

/**
 * @param {string} id
 * @param {number} idx
 * @param {string} base_id
 * @param {number} base_idx
 */
const freeVariationSince = (id, idx, base_id, base_idx) => {
	if (id === current_variation_id) {
		// THIS PLACE 'BOUT TO—
		if (id !== base_id || base_idx <= current_history_idx) {
			navigateToMove(base_id, base_idx - 1, false);
		}
	}
	const variation = move_history[id];
	for (let i = variation.length; i-- > idx;) {
		const subvars = variation[i].variations;
		if (!subvars) {
			continue;
		}
		for (let j = subvars.length; j-- > 0;) {
			freeVariationSince(subvars[j][1], 1, base_id, base_idx);
		}
	}
	if (id !== '0' && idx === 1) {
		const parent = move_history[variation[0].from][variation[0].from_idx];
		const siblings = parent.variations;
		const N = siblings.length;
		for (let i = 0; i < N; i++) {
			if (siblings[i][1] === id) {
				siblings.splice(i, 1);
				break;
			}
		}
		if (N === 1) {
			parent.variations = undefined;
		}
		move_history[id] = undefined;
		return;
	}
	variation.length = idx;
};
const deleteFromHere = (e) => {
	if (e.button !== 0 && e.button !== 2) {
		return;
	}
	freeVariationSince(
		sel_move.variation_id,
		sel_move.idx,
		sel_move.variation_id,
		sel_move.idx
	);
	if (sel_move.variation[sel_move.idx - 1].variations !== undefined) {
		sel_move.variation_id = sel_move.variation[sel_move.idx - 1].variations[0][1];
		sel_move.variation = move_history[sel_move.variation_id];
		sel_move.idx = 1;
		promoteVariation();
	}
	printMoves();
	clearCurrentCtxmenu();
};
m_del.addEventListener('pointerup', deleteFromHere);
m_del.addEventListener('click', deleteFromHere);
vm_del.addEventListener('pointerup', deleteFromHere);
vm_del.addEventListener('click', deleteFromHere);

moves_ctxmenu.addEventListener('contextmenu', preventDefault);
moves_ctxmenu.addEventListener('pointerdown', stopPropagation);
const forceVariationClicked = (e) => {
	if (e.button !== 0 && e.button !== 2) {
		return;
	}
	const id = getNextID();
	const prev = sel_move.variation[sel_move.idx - 1];
	if (prev.variations === undefined) {
		prev.variations = [];
	}
	prev.variations.push([sel_move.variation[sel_move.idx].numeric, id]);
	move_history[id] = [
		{
			from: sel_move.variation_id,
			from_idx: sel_move.idx - 1,
			depth: sel_move.variation[0].depth + 1,
		},
		...sel_move.variation.splice(sel_move.idx)
	];
	// Nothing should have actually changed in the position.
	if (sel_move.variation_id === current_variation_id) {
		current_variation_id = id;
		current_variation = move_history[id];
		current_history_idx -= sel_move.idx - 1;
	}
	printMoves();
	clearCurrentCtxmenu();
};
m_force_var.addEventListener('pointerup', forceVariationClicked);
m_force_var.addEventListener('click', forceVariationClicked);

vmoves_ctxmenu.addEventListener('contextmenu', preventDefault);
vmoves_ctxmenu.addEventListener('pointerdown', stopPropagation);
const promoteVariation = () => {
	const header = sel_move.variation[0];
	/** @type {string} */
	const from = header.from;
	/** @type {Object[]} */
	const parent = move_history[from];
	/** @type {number} */
	const from_idx = header.from_idx;
	const our_moves = sel_move.variation.splice(1);
	our_moves.forEach((v) => v.variations?.forEach(
		/** @param {[number, string]} w */
		(w) => {
			/** @type {Object} */
			const w_header = move_history[w[1]][0];
			w_header.from = from;
			w_header.from_idx += from_idx;
		}
	));
	if (parent.length > from_idx + 1) {
		const parent_moves = parent.splice(from_idx + 1);
		parent_moves.forEach((v) => v.variations?.forEach(
			/** @param {[number, string]} w */
			(w) => {
				/** @type {Object} */
				const w_header = move_history[w[1]][0];
				w_header.from = sel_move.variation_id;
				w_header.from_idx -= from_idx;
			}
		));
		parent[from_idx].variations.find((v) => v[1] === sel_move.variation_id)[0]
			= parent_moves[0].numeric;
		sel_move.variation.push(...parent_moves);
	} else {
		/** @type {[number, string][]} */
		const siblings = parent[from_idx].variations;
		if (siblings.length === 1) {
			parent[from_idx].variations = undefined;
		} else {
			siblings.splice(siblings.findIndex((v) => v[1] === sel_move.variation_id), 1);
		}
		move_history[sel_move.variation_id] = undefined;
	}
	parent.push(...our_moves);
	if (current_variation_id === sel_move.variation_id) {
		current_variation_id = from;
		current_variation = parent;
		current_history_idx += from_idx;
	} else if (current_variation_id === from
			&& current_history_idx > from_idx) {
		current_variation_id = sel_move.variation_id;
		current_variation = sel_move.variation;
		current_history_idx -= from_idx;
	}
	printMoves();
	sel_move.variation_id = from;
	sel_move.variation = parent;
	sel_move.idx += from_idx;
};
/** @param {PointerEvent} e */
const promoteVariationClicked = (e) => {
	if (e.button !== 0 && e.button !== 2) {
		return;
	}
	promoteVariation();
	clearCurrentCtxmenu();
};
vm_promote.addEventListener('pointerup', promoteVariationClicked);
vm_promote.addEventListener('click', promoteVariationClicked);
/** @param {PointerEvent} e */
const toMainClicked = (e) => {
	if (e.button !== 0 && e.button !== 2) {
		return;
	}
	while (sel_move.variation_id !== 0) {
		promoteVariation();
	}
	clearCurrentCtxmenu();
};
vm_to_main.addEventListener('pointerup', toMainClicked);
vm_to_main.addEventListener('click', toMainClicked);
/** @param {PointerEvent} e */
const moveVariation = (e) => {
	if (e.button !== 0 && e.button !== 2) {
		return;
	}
	const header = sel_move.variation[0];
	/** @type {[number, string][]} */
	const siblings = move_history[header.from][header.from_idx].variations;
	const sel_idx = siblings.findIndex((v) => v[1] === sel_move.variation_id);
	const item = siblings[sel_idx];
	if (e.currentTarget === vm_top) {
		siblings.splice(1, sel_idx, ...siblings.slice(0, sel_idx));
		siblings[0] = item;
	} else if (e.currentTarget === vm_up) {
		if (sel_idx === 0) {
			throw Error('Tried to move variation up from the top.');
		}
		siblings[sel_idx] = siblings[sel_idx - 1];
		siblings[sel_idx - 1] = item;
	} else if (e.currentTarget === vm_down) {
		if (sel_idx === siblings.length - 1) {
			throw Error('Tried to move variation down from the bottom.');
		}
		siblings[sel_idx] = siblings[sel_idx + 1];
		siblings[sel_idx + 1] = item;
	} else if (e.currentTarget === vm_bottom) {
		siblings.splice(sel_idx, 1);
		siblings.push(item);
	} else {
		throw Error('moveVariation called with nowhere to move.');
	}
	printMoves();
	clearCurrentCtxmenu();
};
vm_top.addEventListener('pointerup', moveVariation);
vm_top.addEventListener('click', moveVariation);
vm_up.addEventListener('pointerup', moveVariation);
vm_up.addEventListener('click', moveVariation);
vm_down.addEventListener('pointerup', moveVariation);
vm_down.addEventListener('click', moveVariation);
vm_bottom.addEventListener('pointerup', moveVariation);
vm_bottom.addEventListener('click', moveVariation);

//#endregion
//#region Arrows

const getArrowId = (px, py, tx, ty) => (
	'arr' + String.fromCharCode(48 + px, 48 + py, 48 + tx, 48 + ty)
);
/**
 * @param {number} x
 * @param {number} y
 * @param {number} color
 * @param {boolean} is_ghost
 */
const arrowCircle = (x, y, color, is_ghost) => (
	'<circle'
		+ ` id="${is_ghost ? 'ghost' : getArrowId(x, y, x, y)}"`
		+ (is_ghost ? 'opacity="0.707"' : '')
		+ ` cx="${x}" cy="${y}"`
		+ ' r="0.46875"'
		+ ' fill="none"'
		+ ` stroke="var(--color-${color})"`
		+ ' stroke-width="0.0625" />'
);
/**
 * @param {number} px
 * @param {number} py
 * @param {number} tx
 * @param {number} ty
 * @param {number} color
 * @param {boolean} is_ghost
 * @param {number} width
 * @param {boolean} anon
 */
const arrowPoint = (px, py, tx, ty, color, is_ghost, width, anon) => {
	width *= 0.15625;
	// We have to manually subtract the stroke width from the length.
	const w = tx - px, h = ty - py;
	const norm = width / Math.hypot(w, h);
	return '<line'
		+ (anon ? '' : ` id="${is_ghost ? 'ghost' : getArrowId(px, py, tx, ty)}"`)
		+ (
			tx < 0 || tx > 8 || ty < 0 || ty > 8
				? ' opacity="0.29289323"'
				: is_ghost ? ' opacity="0.70710677"' : ''
		)
		+ ` x1="${px}" y1="${py}"`
		+ ` x2="${tx - w * norm}" y2="${ty - h * norm}"`
		+ ` stroke="var(--color-${color})"`
		+ ` stroke-width="${width}"`
		+ ` marker-end="url(#arrowhead-${color})" />`;
};

/** @type {Object} */
let drawn_arrows = {};
/** @type {Object=} */
let default_arrows = undefined;
let default_arrow_xml = '';
const arrow_element = document.getElementById('arrows-inner');
const drawArrow = (px, py, tx, ty, color) => {
	if (tx < 0 || tx > 8 || ty < 0 || ty > 8) {
		return;
	}
	const arrow_id = getArrowId(px, py, tx, ty);
	const entry = drawn_arrows[arrow_id];
	if (entry !== undefined) {
		document.getElementById(arrow_id).remove();
		if (entry === color) {
			delete drawn_arrows[arrow_id];
			return;
		}
	}
	drawn_arrows[arrow_id] = color;
	if (current_variation[current_history_idx].arrows === undefined) {
		current_variation[current_history_idx].arrows = drawn_arrows;
	}
	arrow_element.innerHTML += px === tx && py === ty
			? arrowCircle(px, py, color, false)
			: arrowPoint(px, py, tx, ty, color, false, 1, false);
};

/**
 * @type {{px: number=, py: number=, tx: number=, ty: number=, color: number=,
 *     present: boolean}}
 */
let ghost = {present: false};
const drawGhost = () => {
	const arrow_id = getArrowId(ghost.px, ghost.py, ghost.tx, ghost.ty);
	const entry = drawn_arrows[arrow_id];
	if (entry !== undefined) {
		document.getElementById(arrow_id).setAttribute(
			'opacity',
			entry === ghost.color ? '0.29289323' : '0'
		);
		if (entry === ghost.color) {
			return;
		}
	}
	arrow_element.innerHTML += ghost.px === ghost.tx && ghost.py === ghost.ty
			? arrowCircle(ghost.px, ghost.py, ghost.color, true)
			: arrowPoint(
				ghost.px, ghost.py, ghost.tx, ghost.ty, ghost.color, true, 1, false
			);
};
const eraseGhost = () => {
	const arrow_id = getArrowId(ghost.px, ghost.py, ghost.tx, ghost.ty);
	const entry = drawn_arrows[arrow_id];
	if (entry !== undefined) {
		document.getElementById(arrow_id).removeAttribute('opacity');
		if (entry === ghost.color) {
			return;
		}
	}
	document.getElementById('ghost')?.remove();
};
board_element.addEventListener('pointerdown', (e) => {
	if (e.button !== 2) {
		current_variation[current_history_idx].arrows = drawn_arrows
			= Object.assign({}, default_arrows);
		arrow_element.innerHTML = default_arrow_xml;
		return;
	}
	const {x, y} = getMousedCell(e);
	if (x < 0 || x > 8 || y < 0 || y > 8) {
		return;
	}
	ghost.px = ghost.tx = x;
	ghost.py = ghost.ty = 8 - y;
	ghost.color = 1 * Number(e.shiftKey) | 2 * Number(e.ctrlKey) | 4 * Number(e.altKey);
	drawGhost();
	ghost.present = true;
});
document.addEventListener('pointermove', (e) => {
	if (!ghost.present) {
		return;
	}
	if (!(e.buttons & 2)) {
		eraseGhost();
		ghost.present = false;
		return;
	}
	const {x, y} = getMousedCell(e);
	if (ghost.tx === x && ghost.ty === y) {
		return;
	}
	eraseGhost();
	ghost.tx = x;
	ghost.ty = 8 - y;
	drawGhost();
});
document.addEventListener('pointerup', (e) => {
	if (e.button !== 2 || !ghost.present) {
		return;
	}
	eraseGhost();
	ghost.present = false;
	drawArrow(ghost.px, ghost.py, ghost.tx, ghost.ty, ghost.color);
});

//#endregion
//#region Move history

/** @param {{piece: string, captured: boolean, numeric: number}} move */
const getNotation = (move) => move.piece
		+ (move.captured ? 'x' : '')
		+ getSquareName(move.numeric >> 8);

/**
 * @param {string} variation_id
 * @param {number} idx
 * @param {boolean} don_t_animate
 */
const navigateToMove = (variation_id, idx, don_t_animate) => {
	document.getElementById(`${current_variation_id}:${current_history_idx}`)
		?.removeAttribute('active');

	if (variation_id !== '0' && idx === 0) {
		/** @type {Object} */
		const header = move_history[variation_id][0];
		variation_id = header.from;
		idx = header.from_idx;
	}
	let common_ancestor_id = current_variation_id;
	let variation_common_idx = idx;
	/** @type {number[]=} */
	let variation_idx_hist;
	/** @type {string[]=} */
	let variation_id_hist;
	if (variation_id === '0') {
		common_ancestor_id = '0';
	} else if (current_variation_id !== variation_id) {
		variation_idx_hist = [];
		variation_id_hist = [];
		let variation_ancestor_id = variation_id;
		/** @type {Object} */
		let c0 = move_history[common_ancestor_id][0];
		/** @type {Object[]} */
		let v = move_history[variation_ancestor_id];
		let v0 = v[0];
		while (common_ancestor_id !== variation_ancestor_id) {
			if (!c0.depth && !v0.depth) {
				throw Error('Move history tree has two roots!');
			}
			if (c0.depth >= v0.depth) {
				common_ancestor_id = c0.from;
				c0 = move_history[common_ancestor_id][0];
			}
			// If the two were equal, this will now be true.
			if (c0.depth < v0.depth) {
				variation_id_hist.push(variation_ancestor_id);
				variation_ancestor_id = v0.from;
				variation_idx_hist.push(variation_common_idx);
				variation_common_idx = v0.from_idx;
				v = move_history[variation_ancestor_id];
				v0 = v[0];
			}
		}
	}

	const should_animate = !don_t_animate && !matchMedia('(prefers-reduced-motion)').matches;
	// In order to animate, we need to know where the pieces came from.
	/** @type {Int8Array=} */
	let old_from_new;
	if (should_animate) {
		old_from_new = new Int8Array(81).map((_, i) => board[i] ? i : -1);
	}

	const stepForward = () => {
		/** @type {number} */
		const numeric = current_variation[++current_history_idx].numeric;
		const origin = numeric & 255;
		const target = numeric >> 8;
		if (should_animate) {
			old_from_new[target] = old_from_new[origin];
			old_from_new[origin] = -1;
		}
		board[target] = board[origin];
		board[origin] = 0;
		if (red_to_move) {
			current_fullmove++;
		}
		red_to_move = !red_to_move;
	};
	const stepBackward = () => {
		const item = current_variation[current_history_idx--];
		/** @type {number} */
		const numeric = item.numeric;
		const origin = numeric & 255;
		const target = numeric >> 8;
		if (should_animate) {
			old_from_new[origin] = old_from_new[target];
			old_from_new[target] = -1;
		}
		board[origin] = board[target];
		board[target] = item.captured;
		if (!red_to_move) {
			current_fullmove--;
		}
		red_to_move = !red_to_move;
	}
	while (current_variation_id !== common_ancestor_id) {
		while (current_history_idx > 0) {
			stepBackward();
		}
		const header = current_variation[0];
		current_variation_id = header.from;
		current_variation = move_history[current_variation_id];
		current_history_idx = header.from_idx;
	}
	if (current_history_idx < variation_common_idx) {
		do {
			stepForward();
		} while (current_history_idx < variation_common_idx);
	} else if (current_history_idx > variation_common_idx) {
		do {
			stepBackward();
		} while (current_history_idx > variation_common_idx);
	}
	while (current_variation_id !== variation_id) {
		if (variation_id_hist.length === 0) {
			throw Error('No more nodes to descend, but we haven\'t hit our target.');
		}
		current_variation_id = variation_id_hist.pop();
		current_variation = move_history[current_variation_id];
		current_history_idx = 0;
		const target = variation_idx_hist.pop();
		while (current_history_idx < target) {
			stepForward();
		}
	}
	adjudication = current_variation[current_history_idx].adjudication;
	rule50 = current_variation[current_history_idx].rule50;

	[...document.getElementsByClassName('crown')].forEach((el) => el.remove());
	setUpBoard();
	if (should_animate) {
		const cell_size
			= document.getElementsByClassName('cell').item(0).getBoundingClientRect().width;
		for (const el of document.getElementsByClassName('piece')) {
			const new_pos = getNamedSquare(el.parentElement.id);
			const old_pos = old_from_new[new_pos];
			if (old_pos !== -1) {
				if (old_pos === new_pos) {
					continue;
				}
				const off_x = cell_size * (old_pos % 9 - new_pos % 9);
				// The y-axis is flipped.
				const off_y = cell_size * (Math.floor(new_pos / 9) - Math.floor(old_pos / 9));
				el.style.cssText
					= `transition: none; transform: translateX(${off_x}px) translateY(${off_y}px);`;
			} else {
				el.style.cssText = `transition: none; opacity: 0;`;
			}
			setTimeout(() => el.removeAttribute('style'));
		}
	}

	const current = current_variation[current_history_idx];
	if (idx > 0) {
		document.getElementById(`${variation_id}:${idx}`).setAttribute('active', 'active');
		document.getElementById(getSquareName(current.numeric & 255)).className
			= 'previous cell';
		document.getElementById(getSquareName(current.numeric >> 8)).className
			= 'previous cell';
	}
	const arrows = current.arrows;
	if (arrows !== undefined) {
		drawn_arrows = arrows;
		let arrow_xml = '';
		for (const arrow_id in arrows) {
			const px = arrow_id.charCodeAt(3) - 48,
				py = arrow_id.charCodeAt(4) - 48,
				tx = arrow_id.charCodeAt(5) - 48,
				ty = arrow_id.charCodeAt(6) - 48;
			const color = arrows[arrow_id];
			arrow_xml += px === tx && py === ty
					? arrowCircle(px, py, color, false)
					: arrowPoint(px, py, tx, ty, color, false, 1, false);
		}
		arrow_element.innerHTML = arrow_xml;
	} else {
		drawn_arrows = {};
		arrow_element.innerHTML = '';
	}
	default_arrows = current.default_arrows;
	if (default_arrows !== undefined) {
		default_arrow_xml = '';
		for (const arrow_id in default_arrows) {
			const px = arrow_id.charCodeAt(3) - 48,
				py = arrow_id.charCodeAt(4) - 48,
				tx = arrow_id.charCodeAt(5) - 48,
				ty = arrow_id.charCodeAt(6) - 48;
			const color = default_arrows[arrow_id];
			default_arrow_xml += px === tx && py === ty
					? arrowCircle(px, py, color, false)
					: arrowPoint(px, py, tx, ty, color, false, 1, false);
		}
	}

	updateEvaluation();
}

/** @param {PointerEvent} e */
const moveCallback = (e) => {
	e.currentTarget.blur();
	if (e.currentTarget.getAttribute('active')) {
		return;
	}
	/** @type {[string, string | number]} */
	const move = e.currentTarget.id.split(':');
	move[1] = Number(move[1]);
	navigateToMove(...move, false);
};
/** @param {number=} adjudication */
const getEndText = (adjudication) => {
	switch (adjudication) {
		case 1:
			return '1&ndash;0';
		case 0:
			return '&#189;&ndash;&#189;';
		case -1:
			return '0&ndash;1';
		default:
	}
};
const getVariationHTML = (id, ply) => {
	let moves_html = '<li>'
	/** @type {Object[]} */
	const variation = move_history[id];
	const on_this = current_variation_id === id;
	/** @type {Object=} */
	let previous,
		/** @type {Object=} */
		current;
	let have_fullmove_label = false;
	for (let i = 1; i < variation.length; i++, ply++) {
		previous = current;
		current = variation[i];
		moves_html
			+= '<button'
				+ ` class="variation-move" id="${id}:${i}"`
				+ (on_this && i === current_history_idx ? 'active="active"' : '')
			+ '>'
				+ (
					!(ply & 1) || !have_fullmove_label
						? (
							have_fullmove_label = true,
							`${(ply >> 1) + 1}${ply & 1 ? '&hellip;' : '.'}&nbsp;`
						) : ''
				) + getNotation(current)
			+ '</button>&ZeroWidthSpace;';
		if (current.adjudication !== undefined) {
			moves_html += '<span class="variation-move gap">'
					+ getEndText(current.adjudication)
				+ '</span>';
		}
		if (i > 1 && previous.variations !== undefined) {
			moves_html += '<ul class="variation">';
			for (const v of previous.variations) {
				moves_html += getVariationHTML(v[1], ply);
			}
			moves_html += '</ul>';
			have_fullmove_label = false;
		}
	}
	if (current.variations !== undefined) {
		moves_html += '<ul class="variation">';
		for (const v of current.variations) {
			moves_html += getVariationHTML(v[1], ply);
		}
		moves_html += '</ul>';
	}
	return moves_html;
};
const moves_element = document.getElementById('moves');
moves_element.addEventListener('contextmenu', preventDefault);
const printMoves = () => {
	/** @type {Object[]} */
	const root_variation = move_history['0'];
	let moves_html = '';
	let current = root_variation[0];
	/** @type {number} */
	let ply = current.from_idx;
	let have_fullmove_label = false;
	const on_this = current_variation_id === '0';
	/** @type {Object=} */
	let previous;
	let i = 1;
	for (; i < root_variation.length; i++, ply++) {
		previous = current;
		current = root_variation[i];
		if (!(ply & 1) || !have_fullmove_label) {
			moves_html += `<h1 class="move-number">${(ply >> 1) + 1}</h1>`;
			if (ply & 1) {
				moves_html += '<div class="move gap">&hellip;</div>';
			}
			have_fullmove_label = true;
		}
		moves_html
			+= '<button'
				+ ` class="move" id="0:${i}"`
				+ (on_this && i === current_history_idx ? 'active="active"' : '')
			+ `>${getNotation(current)}</button>`;
		if (current.adjudication !== undefined) {
			if (ply & 1) {
				moves_html += '<div class="move gap"></div>';
			}
			moves_html += `<div class="move gap">${getEndText(current.adjudication)}</div>`;
		}
		if (previous.variations !== undefined) {
			moves_html += '<div class="variation-box"><ul class="variation">';
			for (const v of previous.variations) {
				moves_html += getVariationHTML(v[1], ply);
			}
			moves_html += '</ul></div>';
			have_fullmove_label = false;
		}
	}
	if (current.variations !== undefined) {
		moves_html
			+= '<div class="variation-box"'
				+ (i === 1 ? ' style="margin: 0;"' : '')
			+ '><ul class="variation">';
		for (const v of current.variations) {
			moves_html += getVariationHTML(v[1], ply);
		}
		moves_html += '</ul></div>';
	}
	moves_element.innerHTML = moves_html;
	/**
	 * @param {HTMLElement} menu
	 * @param {HTMLElement} el
	 */
	const addCallback = (menu, el) => {
		if (el.className.includes('gap')) {
			return;
		}
		el.addEventListener('click', moveCallback);
		el.addEventListener('contextmenu', menuCallback(menu));
	}
	for (const el of document.getElementsByClassName('move')) {
		addCallback(moves_ctxmenu, el);
	};
	for (const el of document.getElementsByClassName('variation-move')) {
		addCallback(vmoves_ctxmenu, el);
	}
};

document.addEventListener('keydown', (e) => {
	switch (e.key) {
		case 'ArrowLeft':
			if (current_history_idx > 0) {
				navigateToMove(current_variation_id, current_history_idx - 1, e.repeat);
			}
			break;
		case 'ArrowRight':
			if (current_history_idx < current_variation.length - 1) {
				navigateToMove(current_variation_id, current_history_idx + 1, e.repeat);
			}
			break;
		case 'Home':
			navigateToMove('0', 0, false);
			break;
		case 'End':
			navigateToMove(current_variation_id, current_variation.length - 1, false);
			break;
		case 'Escape':
			clearCurrentCtxmenu();
		// TODO: Up/Down to navigate variations
		default:
	}
});

//#endregion
//#region Piece movement

/**
 * @param {number} piece
 * @param {number} target_piece
 */
const couldTake = (piece, target_piece) => {
	// We can always capture air.
	if (!target_piece) {
		return true;
	}
	// We can't capture our own pieces.
	if ((target_piece & 4) == (piece & 4)) {
		return false;
	}
	// it's like we're in some king of intransitive capture system
	switch (target_piece & 3) {
		case ROCK:
			if ((piece & 3) !== PAPER) {
				return false;
			}
			break;
		case PAPER:
			if ((piece & 3) !== SCISSORS) {
				return false;
			}
			break;
		case SCISSORS:
			if ((piece & 3) !== ROCK) {
				return false;
			}
		default:
	}
	return true;
};
const move_svg
	= '<svg viewBox="0 0 14 14" class="dot"><circle cx="7" cy="7" r="2" /></svg>';
const capture_svg = '<svg viewBox="2 2 30 30" class="dot"><path d="'
		+ 'M 2 2 h 30 v 30 h -30 Z M 0 17 a 17 17 0 0 0 34 0 a 17 17 0 0 0 -34 0 Z'
	+ '" /></svg>';
const drawLegals = () => {
	const active_x = active_square.x;
	const active_y = active_square.y;
	if (active_x === undefined
			|| active_y === undefined) {
		return;
	}
	const piece = board[9 * active_y + active_x];
	for (let off_y = -1; off_y <= 1; off_y++) {
		const y = active_y + off_y;
		if (y < 0 || y > 8) {
			continue;
		}
		for (let off_x = -1; off_x <= 1; off_x++) {
			if (!off_x && !off_y) {
				continue;
			}
			const x = active_x + off_x;
			if (x < 0 || x > 8) {
				continue;
			}
			const target_piece = board[9 * y + x];
			if (!couldTake(piece, target_piece)) {
				continue;
			}
			const square_element = document.getElementById(getSquareName(9 * y + x));
			if (target_piece) {
				square_element.innerHTML += capture_svg;
			} else {
				square_element.innerHTML += move_svg;
			}
		}
	}
};
const clearLegals = () => {
	[...document.getElementsByClassName('dot')].forEach((el) => el.remove());
};

/**
 * Gets the disambiguated name of a piece for use in algebraïc notation.
 *
 * @param {number[]} board The board before the move was played.
 * @param {number} piece The type of piece which moved.
 * @param {number} px The origin x-coördinate.
 * @param {number} py The origin y-coördinate.
 * @param {number} tx The target x-coördinate.
 * @param {number} ty The target y-coördinate.
 *
 * @return {string} The disambiguated name.
 */
const getAlgPieceName = (px, py, tx, ty, board, piece) => {
	let disambig = false;
	for (let qy = ty - 1; qy <= ty + 1; qy++) {
		if (qy < 0 || qy > 8) {
			continue;
		}
		for (let qx = tx - 1; qx <= tx + 1; qx++) {
			if (qx < 0 || qx > 8 || (qx === px && qy === py)) {
				continue;
			}
			if (board[9 * qy + qx] === piece) {
				disambig = true;
				break;
			}
		}
	}
	const same_in_same_row
		= (tx - 1 >= 0 && px !== tx - 1 && board[9 * py + tx - 1] === piece)
			|| (px !== tx && board[9 * py + tx] === piece)
			|| (tx + 1 <= 8 && px !== tx + 1 && board[9 * py + tx + 1] === piece);
	const same_in_same_col
		= (ty - 1 >= 0 && py !== ty - 1 && board[9 * ty - 9 + px] === piece)
			|| (py !== ty && board[9 * ty + px] === piece)
			|| (ty + 1 <= 8 && py !== ty + 1 && board[9 * ty + 9 + px] === piece);
	return piece_letters[piece & 3] + (
		same_in_same_row
			? same_in_same_col
				? String.fromCharCode(97 + px, 49 + py)
				: String.fromCharCode(97 + px)
			: same_in_same_col
				? String.fromCharCode(49 + py)
				: disambig ? String.fromCharCode(97 + px) : ''
	);
};

/**
 * @param {Int8Array} board
 * @param {boolean} red_to_move
 * @param {numeric} rule50
 * @throws {TypeError} If the boardstate is invalid.
 */
const adjudicateBoard = (board, red_to_move, rule50) => {
	if ((board[80] ^ 4) > 4) {
		// You can only lose on your turn.
		if (!red_to_move) {
			throw TypeError('Move had been made after losing.');
		}
		return 1;
	} else if (board[0] > 4) {
		if (red_to_move) {
			throw TypeError('Move had been made after losing.');
		}
		return -1;
	} else if (!board.some((cell, i) => {
			if ((cell - 1) >> 2 !== Number(red_to_move)) {
				return false;
			}
			const y = Math.floor(i / 9), x = i % 9;
			for (let uy = y - 1; uy <= y + 1; uy++) {
				if (uy < 0 || uy > 8) {
					continue;
				}
				for (let ux = x - 1; ux <= x + 1; ux++) {
					if (ux < 0 || ux > 8 || (ux !== x && uy !== y)) {
						continue;
					}
					if (couldTake(cell, board[9 * uy + ux])) {
						return true;
					}
				}
			}
			return false;
		})) {
		return 2 * Number(red_to_move) - 1;
	} else if (rule50 === 200) {
		return 0;
	}
	return undefined;
}

/**
 * @param {number} origin
 * @param {number} target
 * @param {Int8Array} board
 * @param {boolean} red_to_move
 */
const isMoveLegal = (origin, target, board, red_to_move) => {
	const px = origin % 9, py = Math.floor(origin / 9),
		tx = target % 9, ty = Math.floor(target / 9),
		piece = board[origin];
	return origin !== target
			&& Math.abs(tx - px) <= 1
			&& Math.abs(ty - py) <= 1
			&& piece & 3
			&& !!(piece & 4) === red_to_move
			&& couldTake(piece, board[target]);
}
/**
 * Fills in a move and puts it on the history tree.
 *
 * @param {number} origin The origin.
 * @param {number} target The target.
 * @param {{piece: string, captured: number, rule50: number}} move The move to
 *     fill and put.
 */
const fillAndPutMove = (origin, target, move) => {
	const numeric = origin | (target << 8);
	move.numeric = numeric;
	adjudication = adjudicateBoard(board, red_to_move, rule50);
	move.adjudication = adjudication;
	const next = current_variation[current_history_idx + 1];
	if (next !== undefined && next.numeric === numeric) {
		current_history_idx++;
		return;
	}
	const curr = current_variation[current_history_idx];
	/** @type {Object[]=} */
	let curr_variations;
	if (curr.variations !== undefined) {
		curr_variations = curr.variations;
		for (let i = 0; i < curr_variations.length; i++) {
			if (curr_variations[i][0] !== numeric) {
				continue;
			}
			current_variation_id = curr_variations[i][1];
			current_variation = move_history[current_variation_id];
			current_history_idx = 1;
			return;
		}
	}
	if (current_history_idx === current_variation.length - 1) {
		current_variation[++current_history_idx] = move;
		return;
	}
	if (curr_variations === undefined) {
		curr_variations = curr.variations = [];
	}
	const id = getNextID();
	move_history[id] = [
		{
			from: current_variation_id,
			from_idx: current_history_idx,
			depth: current_variation[0].depth + 1
		},
		move,
	];
	curr.variations.push([numeric, id]);
	current_variation = move_history[id];
	current_variation_id = id;
	current_history_idx = 1;
};
/**
 * @param {number} origin
 * @param {number} target
 * @param {boolean} from_drag
 */
const movePiece = (origin, target, from_drag) => {
	if (adjudication !== undefined) {
		return;
	}
	if (!isMoveLegal(origin, target, board, red_to_move)) {
		return;
	}
	const piece = board[origin];
	const target_piece = board[target];
	const px = origin % 9, py = Math.floor(origin / 9),
		tx = target % 9, ty = Math.floor(target / 9);
	const name = getAlgPieceName(px, py, tx, ty, board, piece);
	board[origin] = 0;
	board[target] = piece;
	red_to_move = !red_to_move;
	current_fullmove += 1 - Number(red_to_move);
	rule50 = target_piece ? 0 : rule50 + 1;
	fillAndPutMove(origin, target, {
		piece: name,
		captured: target_piece,
		rule50: rule50,
	});
	// TODO: immediate mode garbage
	printMoves();

	const piece_element = document.getElementById(getSquareName(origin))
			.getElementsByClassName('piece')
			.item(0);
	if (!piece_element) {
		throw Error('Tried to move logical piece which doesn\'t exist in the DOM.');
	}
	piece_element.remove();
	const target_square = document.getElementById(getSquareName(target));
	target_square.getElementsByClassName('piece').item(0)?.remove();
	target_square.appendChild(piece_element);
	// We need to clone the collection since we're messing with it while iterating.
	[...document.getElementsByClassName('previous cell')]
		.forEach((el) => el.className = 'cell');
	document.getElementById(getSquareName(origin)).className = 'previous cell';
	document.getElementById(getSquareName(target)).className = 'previous cell';
	setSide();
	// stupid browser bug
	for (const el of document.getElementsByClassName('piece')) {
		el.addEventListener('pointerdown', dragStart);
	}
	if (!from_drag && !matchMedia?.('(prefers-reduced-motion)')?.matches) {
		const rect = board_element.getBoundingClientRect();
		// The board should be square.
		const size = (rect.width - 2) / 9;
		piece_element.style.cssText = 'transition: none; '
				// The y-axis is inverted.
				+ `transform: translate(${(px - tx) * size}px, ${(ty - py) * size}px);`;
		setTimeout(() => piece_element.removeAttribute('style'));
	}
	default_arrows = undefined;
	drawn_arrows = {};
	arrow_element.innerHTML = default_arrow_xml = '';
	updateEvaluation();
}

/**
 * Gets the cell on the board the mouse is currently in.
 *
 * @param {MouseEvent} e A mouse event to get the cell from.
 *
 * @return {{x: number, y: number}} The moused cell. Always returns a structure
 *     in the form `{x, y}`, where `x` and `y` are numeric values from 0 to 8
 *     representing the cell. The returned values may be negative or above 8,
 *     however, so they must be validated.
 */
const getMousedCell = (e) => {
	const board_rect = board_element.getBoundingClientRect();
	return {
		x: Math.floor(9 * (e.clientX - board_rect.x) / board_rect.width),
		y: 8 - Math.floor(9 * (e.clientY - board_rect.y) / board_rect.height)
	};
}

const clearActiveSquare = () => {
	clearLegals();
	active_square.x = undefined;
	active_square.y = undefined;
	if (active_square.element) {
		active_square.element.removeAttribute('active');
		active_square.element = undefined;
	}
	active_square.clicked = false;
};
/** @param {MouseEvent} e */
const dragRelease = (e) => {
	if (!active_piece) {
		return;
	}
	const piece = active_piece;
	active_piece = undefined;
	const {x: tx, y: ty} = getMousedCell(e);
	if (0 <= tx && tx <= 8 && 0 <= ty && ty <= 8) {
		const parent = piece.parentElement;
		const origin = getNamedSquare(parent.id);
		const target = 9 * ty + tx;
		if (origin === target && !active_square.clicked) {
			active_square.clicked = true;
		} else {
			clearActiveSquare();
			movePiece(origin, target, true);
		}
	}
	piece.removeAttribute('active');
	if (matchMedia?.('(prefers-reduced-motion)')?.matches) {
		piece.removeAttribute('style');
		return;
	}
	piece.style.cssText = 'transition: none; transform: scale(0.925);';
	setTimeout(() => piece.removeAttribute('style'));
};
document.addEventListener('pointerup', dragRelease);
/** @param {MouseEvent} e */
const dragPiece = (e) => {
	if (!(e.buttons & 1)) {
		return dragRelease(e);
	}
	if (!active_piece) {
		return;
	}
	const rect = active_piece.parentElement.getBoundingClientRect();
	active_piece.style.cssText = `left: ${e.clientX - rect.x - 0.5 * rect.width}px;`
			+ ` top: ${e.clientY - rect.y - 0.5 * rect.height}px;`;
};
document.addEventListener('pointermove', dragPiece);

//#endregion
//#region Sidebar

/** @type {HTMLElement=} */
let active_icon;
/** @type {HTMLElement=} */
let sidebar_content;

const clearActiveIcon = () => {
	if (active_icon === undefined) {
		return;
	}
	sidebar_content.removeAttribute('style');
	active_icon.removeAttribute('active');
	active_icon.parentElement.setAttribute('aria-pressed', 'false');
	active_icon = undefined;
}

/**
 * Sets or clears the active icon.
 *
 * @param {PointerEvent} e The event which caused this.
 */
const setActiveIcon = (e) => {
	// jank
	/** @type {HTMLElement} */
	const icon = e.currentTarget.children.item(0);
	if (active_icon !== undefined) {
		const return_after = active_icon === icon;
		clearActiveIcon();
		if (return_after) {
			return;
		}
	}
	active_icon = icon;
	icon.setAttribute('active', 'active');
	e.currentTarget.setAttribute('aria-pressed', 'true');
	sidebar_content = document.getElementById(icon.id + '-content');
	for (const err of sidebar_content.getElementsByClassName('sidebar-error')) {
		err.innerHTML = '';
	}
	sidebar_content.style.cssText = 'display: block;';
}

for (const el of document.getElementsByClassName('bar-item')) {
	el.addEventListener('click', setActiveIcon);
	el.addEventListener('pointerdown', stopPropagation);
}
for (const el of document.getElementsByClassName('sidebar-content')) {
	el.addEventListener('pointerdown', stopPropagation);
}

document.getElementById('theme').addEventListener('change', (e) => {
	/** @type {string} */
	const theme = e.currentTarget.value;
	if (!theme) {
		setOption('theme', undefined);
		document.documentElement.setAttribute('theme', getSystemTheme());
		return;
	}
	setOption('theme', theme);
	document.documentElement.setAttribute('theme', theme);
});

document.addEventListener('pointerdown', (e) => {
	if (e.button !== 0) {
		return;
	}
	clearCurrentCtxmenu();
	clearActiveIcon();
});

//#endregion
//#region Saving/Loading

/**
 * @param {number} from
 * @param {number} to
 */
const applyArrayGrowth = (from, to) => {
	if (from >= to || !to) {
		return from;
	}
	if (to > 0xFFFF_FFFF) {
		return to;
	}
	// Equivaluent to doubling, which is fine, since there's only one array growing.
	return 1 << (32 - Math.clz32(to - 1));
};
const FILE_HEADER = new Uint8Array(JSON.parse('[78,226,154,167,84,118]'));
const FILE_HEADER_LEN = FILE_HEADER.length;
const FILE_VERSION = 2;
/**
 * @param {ReadableStreamDefaultReader<Uint8Array>} reader
 * @param {boolean} add_header
 */
const getReaderContents = async (reader, add_header) => {
	/** @type {ArrayBuffer} */
	let buffer;
	let uint8s;
	const use_dynarray = ArrayBuffer.prototype.resize !== undefined;
	if (use_dynarray) {
		buffer = new ArrayBuffer(16, {maxByteLength: 0xFFFF_FFF0});
		uint8s = new Uint8Array(buffer);
	} else {
		uint8s = new class extends Array {
			set(array, offset = 0) {
				array.forEach((v, i) => {this[offset + i] = v;});
			}
		}(16);
	}
	if (add_header) {
		uint8s.set(FILE_HEADER);
		uint8s.set([FILE_VERSION & 255, FILE_VERSION >> 8], FILE_HEADER_LEN);
	}
	let position = add_header ? FILE_HEADER_LEN + 2 : 0;
	while (true) {
		const read = await reader.read();
		if (read.done) {
			break;
		}
		const N = read.value.length;
		if (use_dynarray) {
			if (buffer.byteLength < position + N) {
				buffer.resize(applyArrayGrowth(buffer.byteLength, position + N));
			}
		}
		uint8s.set(read.value, position);
		position += N;
	}
	if (use_dynarray) {
		return new Uint8Array(buffer.slice(0, position));
	}
	uint8s.splice(position);
	return new Uint8Array(uint8s);
}

const encodeCurrentStudy = async () => {
	/** @type {Object[]} */
	const stripped_chapters = JSON.parse(JSON.stringify(chapters));
	for (const ch of stripped_chapters) {
		for (const key in ch) {
			/** @type {Object[]} */
			const node = ch[key];
			const base = node[0];
			if (key === '0') {
				delete base.from_idx;
				delete base.adjudication;
				delete base.rule50;
				delete base.default_arrows;
				if (Object.keys(base.arrows).length === 0) {
					delete base.arrows;
				}
			}
			delete base.depth;
			for (let i = 1; i < node.length; i++) {
				const el = node[i];
				delete el.piece;
				delete el.captured;
				delete el.adjudication;
				delete el.rule50;
				delete el.default_arrows;
				if (Object.keys(el.arrows).length === 0) {
					delete el.arrows;
				}
			}
		}
	}

	const gzip = new CompressionStream('gzip');
	const writer = gzip.writable.getWriter();
	writer.write(new TextEncoder().encode('{'
		+ `"date_created":${JSON.stringify(new Date().toISOString())},`
		+ `"chapters":${JSON.stringify(stripped_chapters)}`
	+ '}'));
	writer.close();
	return await getReaderContents(gzip.readable.getReader(), true);
};
/** @type {FileSystemFileHandle=} */
let study_save;
/** @param {boolean} show_dialog */
const saveStudy = async (show_dialog) => {
	// Strict mode requires `typeof` here.
	if (typeof(showSaveFilePicker) === 'undefined'
			|| FileSystemFileHandle.prototype.createWritable === undefined) {
		const a = document.createElement('a');
		a.href = URL.createObjectURL(
			new Blob([await encodeCurrentStudy()], {type: 'application/octet-stream'})
		);
		a.download = 'study.zis';
		a.click();
		return;
	}
	if (study_save === undefined) {
		show_dialog = true;
	}
	// Why doesn't JavaScript have goto?
	do {
		if (show_dialog) {
			try {
				study_save = await showSaveFilePicker(JSON.parse('{ \
					"startIn": "documents", \
					"types": [{ \
						"description": "Intransitive Study", \
						"accept": {"application/octet-stream": [".zis"]} \
					}], \
					"suggestedName": "study.zis" \
				}'));
			} catch {
				return;
			}
		}
		try {
			const handle = await study_save.createWritable();
			handle.write({type: 'write', data: await encodeCurrentStudy()});
			handle.close();
		} catch (e) {
			study_save = undefined;
			if (show_dialog) {
				throw e;
			}
			show_dialog = true;
			continue;
		}
		break;
	} while (true);
};
document.getElementById('save-study').addEventListener('click', async () => {
	saveStudy(false);
});
if (typeof(showSaveFilePicker) === 'undefined'
		|| FileSystemFileHandle.prototype.createWritable === undefined) {
	document.getElementById('save-study-as').style.cssText = 'display: none;';
} else {
	document.getElementById('save-study-as')
		.addEventListener('click', () => {saveStudy(true);});
}

/** @param {?} v */
const isn_tObject = (v) => typeof(v) !== 'object' || v === null;
const E_MALFORMED = 'Malformed Intransitive study.';
/**
 * @param {Object} chapter
 * @param {Object[]} node
 * @param {string} key
 * @param {number} depth
 * @param {{board: Int8Array, red_to_move: boolean, rule50: number,
 *     adjudication: number=}} boardstate
 * @param {Set} visited
 */
const saturateChapterNode = (chapter, node, key, depth, boardstate, visited) => {
	if (visited.has(key)) {
		throw Error(E_MALFORMED);
	}
	const N = node.length;
	visited.add(key);

	const saturateArrows = (move) => {
		if (move.arrows !== undefined) {
			const arrows = move.arrows;
			for (const id in arrows) {
				if (!id.match(/^arr[0-8]{4}$/)) {
					throw Error(E_MALFORMED);
				}
				const color = arrows[id];
				if (!Number.isInteger(color) || color < 0 || color > 7) {
					throw Error(E_MALFORMED);
				}
			}
			move.default_arrows = Object.assign({}, arrows);
		} else if (move.default_arrows !== undefined) {
			throw Error(E_MALFORMED);
		}
	}

	const base = node[0];
	if (key === '0') {
		if (typeof(base.fen) !== 'string') {
			throw Error(E_MALFORMED);
		}
		/** @type {string[]} */
		const split_fen = base.fen.split(' ');
		if (split_fen.length !== 4
				|| split_fen[1].length !== 1
				|| !split_fen[2].match(re_int)
				|| !split_fen[3].match(re_int)) {
			throw Error(E_MALFORMED);
		}
		if (!parseFenBoard(split_fen[0], boardstate.board)) {
			throw Error(E_MALFORMED);
		}
		switch (split_fen[1].charCodeAt(0)) {
			default:
				throw Error(E_MALFORMED);
			case 98:
				boardstate.red_to_move = false;
				break;
			case 114:
				boardstate.red_to_move = true;
		}
		base.rule50 = boardstate.rule50 = parseInt(split_fen[2]);
		if (boardstate.rule50 < 0 || boardstate.rule50 > 200) {
			throw Error(E_MALFORMED);
		}
		const fullmove = parseInt(split_fen[3]);
		if (fullmove < 1 || fullmove > 1901) {
			throw Error(E_MALFORMED);
		}
		base.from_idx = 2 * (fullmove - 1) + Number(boardstate.red_to_move);
		try {
			base.adjudication = boardstate.adjudication
				= adjudicateBoard(boardstate.board, boardstate.red_to_move, boardstate.rule50);
		} catch (e) {
			throw Error(E_MALFORMED, {cause: e});
		}
		saturateArrows(base);
	}
	base.depth = depth;

	for (let i = 1; i < N; i++) {
		if (boardstate.adjudication !== undefined) {
			throw Error(E_MALFORMED);
		}
		const move = node[i];
		const numeric = move.numeric;
		if (numeric === undefined
				|| !Number.isInteger(numeric)
				|| numeric < 0
				|| numeric > 65535) {
			throw Error(E_MALFORMED);
		}
		const origin = numeric & 255;
		const target = numeric >> 8;
		if (origin > 80 || target > 80
				|| !isMoveLegal(origin, target, boardstate.board, boardstate.red_to_move)) {
			throw Error(E_MALFORMED);
		}
		move.captured = boardstate.board[target];
		move.piece = getAlgPieceName(
			origin % 9, Math.floor(origin / 9),
			target % 9, Math.floor(target / 9),
			boardstate.board, boardstate.board[origin]
		);
		boardstate.board[target] = boardstate.board[origin];
		boardstate.board[origin] = 0;
		move.rule50 = boardstate.rule50 = move.captured ? 0 : boardstate.rule50 + 1;
		boardstate.red_to_move = !boardstate.red_to_move;
		move.adjudication = boardstate.adjudication
			= adjudicateBoard(boardstate.board, boardstate.red_to_move, boardstate.rule50);
		if (move.adjudication !== undefined && (
				move.variations !== undefined
					|| i !== N - 1
			)) {
			throw Error(E_MALFORMED);
		}
		if (move.eval_time !== undefined) {
			if (typeof(move.eval_time) !== 'number') {
				throw Error(E_MALFORMED);
			}
			const evaluation = move.eval;
			if (isn_tObject(evaluation)
					|| typeof(evaluation.depth) !== 'number'
					|| typeof(evaluation.nodes) !== 'number'
					|| typeof(evaluation.nps) !== 'number'
					|| !Array.isArray(evaluation.multipv)
					|| evaluation.multipv.some((v) => (
						isn_tObject(v)
							|| typeof(v.score) !== 'number'
							|| !Array.isArray(v.pv)
							|| v.pv.some((w) => (
								!Number.isInteger(w)
									|| w < 0
									|| w > 65535
									|| (w & 255) > 80
									|| (w >> 8) > 80
							))
					))) {
				throw Error(E_MALFORMED);
			}
		} else if (move.evaluation !== undefined) {
			throw Error(E_MALFORMED);
		}
		saturateArrows(move);
		if (move.variations === undefined) {
			continue;
		}
		if (!Array.isArray(move.variations)) {
			throw Error(E_MALFORMED);
		}
		for (const v of move.variations) {
			if (!Array.isArray(v) || v.length !== 2) {
				throw Error(E_MALFORMED);
			}
			const key = v[1];
			if (!(key in chapter)) {
				throw Error(E_MALFORMED);
			}
			const variation = chapter[v[1]];
			if (!Array.isArray(variation)
					|| variation.length < 2
					|| variation.some(isn_tObject)
					|| variation[1].numeric !== v[0]) {
				throw Error(E_MALFORMED);
			}
			saturateChapterNode(
				chapter,
				variation,
				key,
				depth + 1,
				{
					board: new Int8Array(boardstate.board),
					red_to_move: boardstate.red_to_move,
					rule50: boardstate.rule50,
				},
				visited
			);
		}
	}
};
/** @param {Uint8Array} study */
const decodeIntoCurrentStudy = async (study) => {
	if (study.length <= FILE_HEADER_LEN + 2) {
		throw Error('Not an Intransitive study.');
	}
	for (let i = 0; i < FILE_HEADER_LEN; i++) {
		if (study[i] !== FILE_HEADER[i]) {
			throw Error('Not an Intransitive study.');
		}
	}
	if ((study[FILE_HEADER_LEN] | (study[FILE_HEADER_LEN + 1] << 8)) > FILE_VERSION) {
		throw Error('Not an Intransitive study.');
	}

	const arcgzip = new DecompressionStream('gzip');
	const writer = arcgzip.writable.getWriter();
	writer.write(study.subarray(FILE_HEADER_LEN + 2));
	writer.close();
	let decoded;
	try {
		decoded = JSON.parse(new TextDecoder().decode(
			await getReaderContents(arcgzip.readable.getReader(), false)
		));
	} catch (e) {
		throw Error(E_MALFORMED, {cause: e});
	}
	if (isn_tObject(decoded)) {
		throw Error(E_MALFORMED);
	}

	const decoded_chapters = decoded.chapters;
	if (!Array.isArray(decoded_chapters)) {
		throw Error(E_MALFORMED);
	}
	let max_id = 0n;
	for (const ch of decoded_chapters) {
		if (isn_tObject(ch)) {
			throw Error(E_MALFORMED);
		}
		const root = ch['0'];
		if (!Array.isArray(root)
				|| root.length < 1
				|| root.some(isn_tObject)) {
			throw Error(E_MALFORMED);
		}
		const visited = new Set();
		saturateChapterNode(ch, root, '0', 0, {board: new Int8Array(81)}, visited);
		try {
			for (const id of visited) {
				const id_n = BigInt(id);
				if (id_n > max_id) {
					max_id = id_n;
				}
			}
		} catch (e) {
			throw Error(E_MALFORMED, {cause: e});
		}
	}
	chapters = decoded_chapters;
	id_buffer = max_id;
	loadChapter(0);
};
document.getElementById('load-study').addEventListener('click', async () => {
	if (typeof(showOpenFilePicker) !== 'undefined'
			&& FileSystemFileHandle.prototype.getFile !== undefined) {
		/** @type {FileSystemFileHandle=} */
		let file;
		try {
			file = (await showOpenFilePicker(JSON.parse('{ \
				"startIn": "documents", \
				"types": [{ \
					"description": "Intransitive Study", \
					"accept": {"application/octet-stream": [".zis"]} \
				}] \
			}')))[0];
		} catch {
			return;
		}
		try {
			await decodeIntoCurrentStudy(
				new Uint8Array(await (await file.getFile()).arrayBuffer())
			);
			clearActiveIcon();
		} catch (e) {
			console.error(e);
			document.getElementById('save-load-error').textContent = e.message;
		}
		return;
	}
	const input = document.createElement('input');
	input.type = 'file';
	input.accept = '.zis';
	try {
		await new Promise((resolve, reject) => {
			input.addEventListener('change', resolve, ONCE);
			input.addEventListener('cancel', reject, ONCE);
			input.click();
		});
	} catch {
		return;
	}
	try {
		await decodeIntoCurrentStudy(
			new Uint8Array(await input.files[0].arrayBuffer())
		);
		clearActiveIcon();
	} catch {
		console.error(e);
		document.getElementById('save-load-error').textContent = e.message;
	}
});

//#endregion
//#region Importing

/** @param {string} game_id */
const loadMeafGame = async (game_id) => {
	const response = await fetch(
		new URL('https://meaf.us/rps2/api/game_history?gameID=' + game_id)
	);
	if (!response.ok) {
		return false;
	}
	/** @type {Object} */
	const game = await response.json();
	if (game.error) {
		return false;
	}

	// On meaf.us, the starting position is hardcoded to be the default one.
	const imported_board = getStartpos();
	const imported_tree = JSON.parse(DEFAULT_EMPTY_TREE_JSON);
	let imported_rule50 = 0;
	let imported_red_to_move = false;
	const mainline = imported_tree['0'];
	for (const move of game.moveHistory) {
		/** @type {string} */
		const actual_move = move.move;
		const px = actual_move.charCodeAt(0) - 65, py = actual_move.charCodeAt(1) - 49,
			tx = actual_move.charCodeAt(2) - 65, ty = actual_move.charCodeAt(3) - 49;
		const origin = 9 * py + px, target = 9 * ty + tx;
		const piece = imported_board[origin];
		const target_piece = imported_board[target];
		const name = getAlgPieceName(px, py, tx, ty, imported_board, piece);

		if (!isMoveLegal(origin, target, imported_board, imported_red_to_move)) {
			console.error('Got invalid game from meaf.us!');
			return false;
		}
		imported_board[origin] = 0;
		imported_board[target] = piece;
		imported_red_to_move = !imported_red_to_move;
		imported_rule50 = target_piece ? 0 : imported_rule50 + 1;
		mainline.push({
			numeric: origin | (target << 8),
			adjudication: adjudicateBoard(
				imported_board, imported_red_to_move, imported_rule50
			),
			piece: name,
			captured: target_piece,
			rule50: imported_rule50,
		});
	}

	const imported_end = new Int8Array(81);
	for (const cell in game.board) {
		/** @type {{type: 'R' | 'P' | 'S', player: 'blue' | 'red'}} */
		const item = game.board[cell];
		let piece = 0;
		switch (item.type) {
			default:
				console.error('Got invalid game from meaf.us!');
				return false;
			case 'R':
				piece |= ROCK;
				break;
			case 'P':
				piece |= PAPER;
				break;
			case 'S':
				piece |= SCISSORS;
		}
		switch (item.player) {
			default:
				console.error('Got invalid game from meaf.us!');
				return false;
			case 'red':
				piece |= RED;
			case 'blue':
		}
		imported_end[getNamedSquare(cell)] = piece;
	}
	if (!imported_board.every((v, i) => v === imported_end[i])) {
		console.error('Got invalid game from meaf.us!');
		return false;
	}

	for (const i in move_history) {
		delete move_history[i];
	}
	Object.assign(move_history, imported_tree);
	current_variation_id = '0';
	current_variation = move_history['0'];
	current_history_idx = 0;
	board = getStartpos();
	red_to_move = false;
	current_fullmove = 1;
	rule50 = 0;
	adjudication = current_variation[0].adjudication;
	printMoves();
	navigateToMove('0', 0, true);
	return true;
};

const meaf_search_bar = document.getElementById('meaf-search');
const meaf_search_error = document.getElementById('meaf-search-error');
const meaf_search_results = document.getElementById('meaf-search-results');
const searchMeaf = async () => {
	meaf_search_results.innerHTML = '';
	const value = meaf_search_bar.value;
	if (!value) {
		return;
	}

	try {
		const value_url = new URL(value);
		if (!value_url.protocol.match(/^https?:/)
				|| value_url.hostname !== 'meaf.us'
				|| value_url.pathname !== '/rps2/'
				|| value_url.searchParams.size !== 1) {
			throw undefined;
		}
		const game_id = value_url.searchParams.get('gameID');
		if (game_id === null) {
			throw undefined;
		}
		meaf_search_results.textContent = 'Loading\u2026';
		if (!await loadMeafGame(game_id)) {
			meaf_search_error.textContent = 'Failed to load game.';
		} else {
			clearActiveIcon();
		}
		meaf_search_results.innerHTML = '';
		meaf_search_bar.value = '';
		return;
	} catch {}

	meaf_search_results.textContent = 'Loading\u2026';
	// Games can only be fetched up to 100 at a time.
	const fetched = await fetch(new URL(
		'https://meaf.us/rps2/api/past_games?limit=100&participant=' + encodeURI(value)
	));
	if (!fetched.ok) {
		meaf_search_error.textContent = '';
	}
	/**
	 * @type {{games: {gameID: string, playernames: [string, string], winner:
	 *     string, endTime: string, options: {ranked: boolean}, ratingsBefore:
	 *     Object}[]}}
	 */
	const results = await fetched.json();
	const games = results.games;
	let formatted = '';
	for (const game of games) {
		formatted += `<button game-id="${game.gameID}">`;
		const playernames = game.playernames;
		formatted += `<b>${playernames[0]}</b>`;
		if (game.options.ranked) {
			formatted += ` (${Math.round(game.ratingsBefore[playernames[0]])})`;
		}
		formatted += ` vs. <b>${playernames[1]}</b>`;
		if (game.options.ranked) {
			formatted += ` (${Math.round(game.ratingsBefore[playernames[1]])})`;
		} else {
			formatted += ' (casual)';
		}
		const end_time = new Date(game.endTime);
		formatted += `<br>Finished ${end_time.toLocaleDateString()}`
			+ ` at ${end_time.toLocaleTimeString()}`;
		formatted += '</button>';
	}
	if (formatted !== '') {
		meaf_search_results.innerHTML = formatted;
	} else {
		meaf_search_results.textContent = 'No results.';
	}
	for (const child of meaf_search_results.children) {
		child.addEventListener('click', async (e) => {
			meaf_search_results.textContent = 'Loading\u2026';
			if (!await loadMeafGame(e.currentTarget.getAttribute('game-id'))) {
				meaf_search_error.textContent = 'Failed to load game.';
			} else {
				clearActiveIcon();
			}
			meaf_search_results.innerHTML = '';
			meaf_search_bar.value = '';
		});
	}
};
meaf_search_bar.addEventListener('keydown', (e) => {
	if (e.key === 'Enter') {
		searchMeaf();
	}
});
document.getElementById('meaf-search-submit')
	.addEventListener('click', searchMeaf);

//#endregion
//#region Accuracy

const getWinChance = (cp) => {
	if (Math.abs(cp) > Engine.EVAL_MAX) {
		return Number(cp >= 0);
	}
	// Formula from Lichess.
	// TODO: Magic constant 0.00368208 taken from chess; may not apply well here
	return 0.5 + 0.5 * (2 / (1 + Math.exp(-0.00368208 * cp)) - 1);
}
const getMoveAccuracy = (win_before, win_after) => (
	// Formula from Lichess.
	1.031668 * Math.exp(-4.354 * (win_before - win_after)) - 0.031669
);

//#endregion
//#region Engine Display

let engine_loaded = false;
let engine_enabled = !!getOption('engine-on');

const eval_box = document.getElementById('eval-box');

/**
 * Converts an evaluation to a string.
 *
 * @param {number} cp The evaluation from the engine.
 *
 * @return {string} The printable eval.
 */
const getEvalString = (cp) => {
	cp *= 1 - 2 * Number(red_to_move);
	const imbalance = Math.abs(cp);
	if (imbalance > Engine.EVAL_MAX) {
		return '#' + (cp > 0 ? '+' : '\u2212') + String(Engine.EVAL_MATE - imbalance);
	}
	return (cp > 0 ? '+' : cp === 0 ? '\xB1' : '\u2212')
		+ (
			eval_in_pieces
				// magic number i pulled out of my ass
				? 0.001 * Math.round(1.861797350519155 * imbalance)
				: 0.01 * imbalance
		).toPrecision(eval_in_pieces ? 4 : 3).slice(0, eval_in_pieces ? 5 : 4)
};
/** @param {number} nps */
const getNPSString = (nps) => {
	if (nps <= 0) {
		return '0&nbsp;n/s';
	}
	const prefixes = ['', 'k', 'M', 'G'];
	let exponent = Math.floor(Math.log10(nps) / 3);
	let mantissa = nps / Math.pow(1000, exponent);
	if (mantissa >= 999.5) {
		mantissa = 1;
		exponent++;
	}
	return mantissa.toPrecision(3) + '&nbsp;' + prefixes[exponent] + 'n/s';
};
const eval_element = document.getElementById('eval');
const engine_name_element = document.getElementById('engine-name');
const engine_depth_element = document.getElementById('engine-depth');
/** @param {HTMLElement=} */
let eval_depth_element;
/** @param {HTMLElement=} */
let eval_speed_element;

/**
 * @param {{{depth: number, nodes: number, nps: number, multipv: {score: number,
 *     pv: number[]=}[]}}} evaluation
 */
const printEval = (evaluation) => {
	eval_element.innerHTML = getEvalString(evaluation.multipv[0].score);
	eval_depth_element.innerHTML = String(evaluation.depth);
	eval_speed_element.innerHTML = getNPSString(evaluation.nps);
};
const engine_preview_element = document.getElementById('engine-preview');
const bestmove_element = document.getElementById('bestmove');
const clearEnginePreview = () => {
	engine_preview_element.innerHTML = '';
	bestmove_element.removeAttribute('style');
}
/** @param {PointerEvent} e */
const lineMoveMouseOver = (e) => {
	const {[0]: line_no, [1]: idx}
		= e.currentTarget.id.split(':').splice(1).map(Number);
	const pv = current_variation[current_history_idx].eval.multipv[line_no].pv;
	let arrows = '';
	for (let i = 0; i <= idx; i++) {
		const numeric = pv[i];
		arrows += arrowPoint(
			(numeric & 255) % 9,
			8 - Math.floor((numeric & 255) / 9),
			(numeric >> 8) % 9,
			8 - Math.floor((numeric >> 8) / 9),
			8, false, 1, true
		);
	}
	bestmove_element.style.cssText = 'display: none;';
	engine_preview_element.innerHTML = arrows;
};
/** @param {FocusEvent} e */
const lineMoveFocus = (e) => {
	if (was_click) {
		return;
	}
	document.getElementById('line-' + String(e.currentTarget.id.split(':')[1]))
		.setAttribute('focus', 'focus');
};
/** @param {FocusEvent} e */
const lineMoveBlur = (e) => {
	document.getElementById('line-' + String(e.currentTarget.id.split(':')[1]))
		.removeAttribute('focus');
};
/** @param {PointerEvent} e */
const lineMoveMouseUp = (e) => {
	e.target.removeEventListener('pointerup', lineMoveMouseUp);
	e.target.removeEventListener('click', lineMoveMouseUp);

	const variation_id_before = current_variation_id;
	const variation_before = current_variation;
	const history_idx_before = current_history_idx;
	const red_to_move_before = red_to_move;
	const fullmove_before = current_fullmove;

	const {[0]: line_no, [1]: idx}
		= e.currentTarget.id.split(':').splice(1).map(Number);
	const pv = current_variation[current_history_idx].eval.multipv[line_no].pv;
	const board_clone = new Int8Array(board);
	for (let i = 0; i <= idx; i++) {
		const numeric = pv[i];
		const origin = numeric & 255;
		const target = numeric >> 8;
		const piece = board_clone[origin];
		const target_piece = board_clone[target];
		const name = getAlgPieceName(
			origin % 9, Math.floor(origin / 9),
			target % 9, Math.floor(target / 9),
			board_clone, piece
		);
		board_clone[target] = piece;
		board_clone[origin] = 0;
		red_to_move = !red_to_move;
		current_fullmove += 1 - Number(red_to_move);
		rule50 = target_piece ? 0 : rule50 + 1;
		fillAndPutMove(origin, target, {
			piece: name,
			captured: target_piece,
			rule50: rule50,
		});
	}
	const variation_id_after = current_variation_id;
	const history_idx_after = current_history_idx;

	current_variation_id = variation_id_before;
	current_variation = variation_before;
	current_history_idx = history_idx_before;
	red_to_move = red_to_move_before;
	current_fullmove = fullmove_before;
	printMoves();
	navigateToMove(variation_id_after, history_idx_after, false);
};
/**
 * @param {{score: number, pv: number[]=}=} line
 * @param {number} line_no
 */
const printLine = (line, line_no) => {
	if (!line || !line.pv || !line.pv.length) {
		return;
	}
	const line_element = document.getElementById('line-' + String(line_no));
	if (!line_element) {
		return;
	}
	let line_html
		= '<div class="down-arrow"><svg viewbox="0 0 6 8" aria-hidden="true">'
			+ '<path d="M 1 3 l 2 2 l 2 -2" />'
		+ `</svg></div><h2>${getEvalString(line.score)}</h2>`;
	const board_clone = new Int8Array(board);
	const pv = line.pv;
	let i = 0;
	let fullmove_clone = current_fullmove;
	let red_to_move_clone = red_to_move;
	// messed up and evil `for` loop
	while (true) {
		const numeric = pv[i];
		const origin = numeric & 255;
		const target = numeric >> 8;
		const piece = board_clone[origin];
		line_html += `<button id="lmove:${line_no}:${i}" class="line-move">`
				+ (
					i !== 0 && !red_to_move_clone
						? `${fullmove_clone}.&nbsp;`
						: ''
				) + getAlgPieceName(
					origin % 9, Math.floor(origin / 9),
					target % 9, Math.floor(target / 9),
					board_clone, piece
				) + (board_clone[target] ? 'x' : '')
				+ getSquareName(target)
			+ '</button>';
		fullmove_clone += Number(red_to_move_clone);
		red_to_move_clone = !red_to_move_clone;
		i++;
		if (i >= pv.length) {
			break;
		}
		board_clone[origin] = 0;
		board_clone[target] = piece;
	}
	clearEnginePreview();
	line_element.innerHTML = line_html;
	for (const el of line_element.getElementsByClassName('line-move')) {
		el.addEventListener('pointerdown', stopPropagation);
		el.addEventListener('pointerup', lineMoveMouseUp);
		el.addEventListener('click', lineMoveMouseUp);
		el.addEventListener('pointerenter', lineMoveMouseOver);
		el.addEventListener('pointerleave', clearEnginePreview);
		el.addEventListener('focus', lineMoveFocus);
		el.addEventListener('blur', lineMoveBlur);
	}
};

let opened_line = -1;
/** @param {PointerEvent} e */
const lineMouseDown = (e) => {
	const line_no = Number(e.currentTarget.id.slice(5));
	if (opened_line === line_no) {
		document.getElementById('line-' + String(line_no)).removeAttribute('open');
		opened_line = -1;
		return;
	}
	if (opened_line >= 0) {
		document.getElementById('line-' + String(opened_line)).removeAttribute('open');
	}
	document.getElementById('line-' + String(line_no)).setAttribute('open', 'open');
	opened_line = line_no;
};
const clearLines = () => {
	let lines_html = '';
	for (let i = 0; i < engine_lines; i++) {
		lines_html += `<div><div id="line-${i}" class="eval-line"></div></div>`;
	}
	clearEnginePreview();
	document.getElementById('eval-lines').innerHTML = lines_html;
	opened_line = -1;
	for (const el of document.getElementsByClassName('eval-line')) {
		el.addEventListener('pointerdown', lineMouseDown);
	}
};

/** @param {{score: number, pv: number[]=}[]} multipv */
const drawBestmoves = (multipv) => {
	const optimum = getWinChance(multipv[0].score);
	bestmove_element.innerHTML = multipv.slice(0, engine_lines).map((v, i) => {
		if (!v.pv) {
			return '';
		}
		const numeric = v.pv[0];
		const win_chance = getWinChance(v.score);
		if (optimum - win_chance >= 0.15) {
			return '';
		}
		const accuracy = getMoveAccuracy(optimum, win_chance);
		return arrowPoint(
			(numeric & 255) % 9,
			8 - Math.floor((numeric & 255) / 9),
			(numeric >> 8) % 9,
			8 - Math.floor((numeric >> 8) / 9),
			8, false,
			i === 0 ? 1 : Math.SQRT1_2 * accuracy * accuracy,
			true
		);
	}).join('');
};

const prodEngine = async () => {
	const current = current_variation[current_history_idx];
	if (current.eval_time !== undefined
			&& current.eval_time >= engine_think_time
			&& current.eval.multipv.length >= engine_lines) {
		await Engine.stopThinking();
		printEval(current.eval);
		eval_speed_element.innerHTML = 'Finished';
		clearLines();
		current.eval.multipv.forEach(printLine);
		drawBestmoves(current.eval.multipv);
		return;
	}
	if (current.adjudication !== undefined) {
		await Engine.stopThinking();
		printEval(
			{
				depth: 1,
				nodes: 0,
				nps: 0,
				multipv: [{score: adjudication ? -Engine.EVAL_MATE : 0}],
			},
		);
		eval_speed_element.innerHTML = 'Finished';
		clearLines();
		bestmove_element.innerHTML = '';
		return;
	}
	clearLines();
	bestmove_element.innerHTML = '';
	Engine.sendPosition(getFen(), current_variation[current_history_idx]);
}

const updateEvaluation = async () => {
	if (!engine_loaded || !engine_enabled) {
		return;
	}
	await prodEngine();
};

//#endregion
//#region Engine Options

/**
 * @param {string} name
 * @param {number} value
 */
const formatOption = (name, value) => {
	switch (name) {
		case 'think-time':
			if (value === Infinity) {
				return '&infin;&nbsp;s';
			}
			return (0.001 * value).toPrecision(2) + '&nbsp;s';
		case 'tt-size':
			return String(value) + '&nbsp;MB';
		default:
	}
	return String(value);
};
/**
 * @param {string} name
 * @param {number} value
 */
const ariaFormatOption = (name, value) => {
	switch (name) {
		case 'think-time':
			if (value === Infinity) {
				return 'Infinite';
			}
			return (0.001 * value).toPrecision(2).replace('.0', '')
				+ ' second'
				+ (value === 1000 ? '' : 's');
		case 'tt-size':
			return String(value) + ' megabyte' + (value === 1 ? '' : 's');
		default:
	}
	throw Error('Tried to aria format non-aria option.');
};

document.getElementById('engine-on').addEventListener('change', (e) => {
	engine_enabled = e.currentTarget.checked;
	setOption('engine-on', engine_enabled ? 'true' : '');
	if (engine_enabled) {
		eval_box.style.display = null;
		updateEvaluation();
		return;
	}
	eval_box.style.display = 'none';
	bestmove_element.innerHTML = '';
	if (engine_loaded) {
		Engine.stopThinking();
	}
});

document.getElementById('engine-arrows').addEventListener('change', (e) => {
	const checked = e.currentTarget.checked;
	setOption('engine-arrows', checked ? 'true' : '');
	if (checked) {
		bestmove_element.removeAttribute('class');
	} else {
		bestmove_element.setAttribute('class', 'hidden');
	}
});

/** @param {string} option_value */
const inPiecesFrom = (option_value) => option_value === 'pieces';
let eval_in_pieces = inPiecesFrom(getOption('units'));
document.getElementById('units').addEventListener('change', (e) => {
	/** @type {string} */
	const value = e.currentTarget.value;
	eval_in_pieces = inPiecesFrom(value);
	printEval(
		current_variation[current_history_idx].eval
			?? JSON.parse('{\
				"depth": 0,\
				"nodes": 0,\
				"nps": 0,\
				"multipv": [{"score": 0, "pv": null}],\
			}')
	);
	setOption('units', value);
});

let engine_lines = Number(getOption('lines'));
const lines_element = document.getElementById('lines');
document.getElementById('lines-value').innerHTML
	= formatOption('lines', engine_lines);
/**
 * @param {number} value
 * @param {boolean} should_update
 */
const updateLines = (value, should_update) => {
	document.getElementById('lines-value').innerHTML = formatOption('lines', value);
	if (!should_update || value === engine_lines) {
		return;
	}
	engine_lines = value;
	setOption('lines', String(value));
	if (!engine_loaded) {
		return;
	}
	if (!Engine.isThinking()) {
		Engine.setOption('MultiPV', value);
		clearLines();
		Engine.resumeThinking();
		return;
	}
	(async () => {
		await Engine.stopThinking();
		try {
			const old_lines = Engine.getOptionValue('MultiPV');
			const new_lines = Engine.setOption('MultiPV', Math.max(1, engine_lines));
			clearLines();
			if (new_lines > old_lines) {
				Engine.resumeThinking();
			}
		} catch {}
	})();
};
const linesListener = () => {
	updateLines(Number(lines_element.value), false);
};
lines_element.addEventListener('change', () => {
	updateLines(Number(lines_element.value), true);
});
const removeLinesListener = () => {
	document.removeEventListener('pointermove', linesListener);
	document.removeEventListener('pointerup', removeLinesListener);
};
lines_element.addEventListener('pointerdown', () => {
	document.addEventListener('pointermove', linesListener);
	document.addEventListener('pointerup', removeLinesListener);
	setTimeout(linesListener);
});

/** @param {number} option_value */
const thinkTimeFrom = (option_value) => {
	if (option_value >= 15) {
		return Infinity;
	}
	return 1000 * 2 ** (option_value / 3);
}
let engine_think_time = thinkTimeFrom(Number(getOption('think-time')));
const think_time_element = document.getElementById('think-time');
document.getElementById('think-time-value').innerHTML
	= formatOption('think-time', engine_think_time);
think_time_element.ariaValueText
	= ariaFormatOption('think-time', engine_think_time);
/**
 * @param {number} value
 * @param {boolean} should_update
 */
const updateThinkTime = (value, should_update) => {
	const time = thinkTimeFrom(value);
	document.getElementById('think-time-value').innerHTML
		= formatOption('think-time', time);
	think_time_element.ariaValueText = ariaFormatOption('think-time', time);
	if (!should_update || time === engine_think_time) {
		return;
	}
	engine_think_time = time;
	setOption('think-time', String(value));
	if (engine_loaded) {
		Engine.setThinkingTime(time);
	}
	if (!Engine.isThinking()
			&& current_variation[current_history_idx].eval_time < engine_think_time) {
		Engine.resumeThinking();
	}
};
const thinkTimeListener = () => {
	updateThinkTime(Number(think_time_element.value), false);
};
think_time_element.addEventListener('change', () => {
	updateThinkTime(Number(think_time_element.value), true);
});
const removeThinkTimeListener = () => {
	document.removeEventListener('pointermove', thinkTimeListener);
	document.removeEventListener('pointerup', removeThinkTimeListener);
};
think_time_element.addEventListener('pointerdown', () => {
	document.addEventListener('pointermove', thinkTimeListener);
	document.addEventListener('pointerup', removeThinkTimeListener);
	setTimeout(thinkTimeListener);
});

let engine_tt_size = Number(getOption('tt-size'));
const tt_size_element = document.getElementById('tt-size');
document.getElementById('tt-size-value').innerHTML
	= formatOption('tt-size', engine_tt_size);
tt_size_element.ariaValueText = ariaFormatOption('tt-size', engine_tt_size);
/**
 * @param {number} value
 * @param {boolean} should_update
 */
const updateTTSize = (value, should_update) => {
	document.getElementById('tt-size-value').innerHTML
		= formatOption('tt-size', value);
	tt_size_element.ariaValueText = ariaFormatOption('tt-size', value);
	if (!should_update || value === engine_tt_size) {
		return;
	}
	engine_tt_size = value;
	setOption('tt-size', String(value));
	if (engine_loaded) {
		if (!Engine.isThinking()) {
			Engine.setOption('Hash', value);
		} else {
			(async () => {
				await Engine.stopThinking();
				try {
					// For synchronization, it's important the global is used.
					Engine.setOption('Hash', engine_tt_size);
					Engine.resumeThinking();
				} catch (_) {}
			})();
		}
	}
};
const TTSizeListener = () => {
	updateTTSize(Number(tt_size_element.value), false);
};
tt_size_element.addEventListener('change', () => {
	updateTTSize(Number(tt_size_element.value), true);
});
const removeTTSizeListener = () => {
	document.removeEventListener('pointermove', TTSizeListener);
	document.removeEventListener('pointerup', removeTTSizeListener);
};
tt_size_element.addEventListener('pointerdown', () => {
	document.addEventListener('pointermove', TTSizeListener);
	document.addEventListener('pointerup', removeTTSizeListener);
	setTimeout(TTSizeListener);
});

let engine_threads = Number(getOption('threads'));
const threads_element = document.getElementById('threads');
document.getElementById('threads-value').innerHTML
	= formatOption('threads', engine_threads);
/**
 * @param {number} value
 * @param {boolean} should_update
 */
const updateThreads = (value, should_update) => {
	document.getElementById('threads-value').innerHTML
		= formatOption('threads', value);
	if (!should_update || value === engine_threads) {
		return;
	}
	engine_threads = value;
	setOption('threads', String(value));
	if (engine_loaded) {
		if (!Engine.isThinking()) {
			Engine.setOption('Threads', value);
		} else {
			(async () => {
				await Engine.stopThinking();
				try {
					Engine.setOption('Threads', engine_threads);
					Engine.resumeThinking();
				} catch {}
			})();
		}
	}
};
const threadsListener = () => {
	updateThreads(Number(threads_element.value), false);
};
threads_element.addEventListener('change', () => {
	updateThreads(Number(threads_element.value), true);
});
const removeThreadsListener = () => {
	document.removeEventListener('pointermove', threadsListener);
	document.removeEventListener('pointerup', removeThreadsListener);
};
threads_element.addEventListener('pointerdown', () => {
	document.addEventListener('pointermove', threadsListener);
	document.addEventListener('pointerup', removeThreadsListener);
	setTimeout(threadsListener);
});

//#endregion
// Engine loading must be done last.
//#region Engine Loading

let engine_has_fataled = false;
const engineFatal = (message) => {
	engine_has_fataled = true;
	eval_box.innerHTML = '<h1 class="eval-error">'
			+ 'Failed to load engine. Try reloading the page, or check the logs.'
		+ '</h1><hr>';
	return message;
};

if (!crossOriginIsolated) {
	throw engineFatal(Error('Not cross-origin isolated.'));
}
const Engine = (await import('./engine/js/engine.js')).default;
try {
	await Engine.init({
		nnue_location: new URL('./engine/dist/rps-v6.nnue', import.meta.url),
		policy_location: new URL('./engine/dist/rps-policy.rpspolicy', import.meta.url),
	});
} catch (e) {
	throw engineFatal(e);
}
engine_name_element.innerHTML = 'Hushhush 13 688&nbsp;KB';
eval_element.innerHTML = getEvalString(0, false);
engine_depth_element.innerHTML = 'Depth <span id="eval-depth">0</span>'
		+ ' &middot; <span id="eval-speed">0&nbsp;n/s</span>';
eval_depth_element = document.getElementById('eval-depth');
eval_speed_element = document.getElementById('eval-speed');

if (Engine.hasOption('Hash')) {
	let max = Engine.getOptionMax('Hash');
	if (max !== undefined) {
		max = Math.min(tt_size_element.max, max);
		tt_size_element.max = max;
		tt_size_element.ariaValueMax = ariaFormatOption('tt-size', max);
		if (Number(tt_size_element.value) > max) {
			tt_size_element.value = String(max);
			tt_size_element.ariaValueText = tt_size_element.ariaValueMax;
		}
	}
	let min = Engine.getOptionMin('Hash');
	if (min > 1) {
		min = Math.max(tt_size_element.min, min);
		tt_size_element.min = min;
		tt_size_element.ariaValueMax = ariaFormatOption('tt-size', min);
		if (Number(tt_size_element.value) < min) {
			tt_size_element.value = String(min);
			tt_size_element.ariaValueText = tt_size_element.ariaValueMin;
		}
	}
	engine_tt_size = Engine.setOption('Hash', engine_tt_size);
} else {
	document.getElementById('tt-size-outer').style.cssText = "display: none;";
}
if (Engine.hasOption('Threads')) {
	let max = Engine.getOptionMax('Threads');
	if (max !== undefined) {
		max = Math.min(threads_element.max, max);
		threads_element.max = max;
		if (Number(threads_element.value) > max) {
			threads_element.value = String(max);
		}
	}
	let min = Engine.getOptionMin('Threads');
	if (min > 1) {
		min = Math.max(threads_element.min, min);
		threads_element.min = min;
		if (Number(threads_element.value) < min) {
			threads_element.value = String(min);
		}
	}
	engine_threads = Engine.setOption('Threads', engine_threads);
} else {
	document.getElementById('threads-outer').style.cssText = 'display: none;';
}
if (Engine.hasOption('MultiPV')) {
	let max = Engine.getOptionMax('MultiPV');
	if (max !== undefined) {
		max = Math.min(lines_element.max, max);
		lines_element.max = max;
		if (Number(lines_element.value) > max) {
			lines_element.value = String(max);
		}
	}
	Engine.setOption('MultiPV', engine_lines);
	engine_lines = Math.min(max, engine_lines);
} else {
	document.getElementById('lines-outer').style.cssText = 'display: none;';
}

Engine.send('newgame');
try {
	await Engine.roundtrip('isready', 'readyok');
} catch (e) {
	throw engineFatal(e);
}

Engine.setThinkingTime(engine_think_time);
/**
 * @param {{depth: number, nodes: number, nps: number, multipv: {score: number,
 *     pv: number[]=}[]}} evaluation The entire evaluation object.
 * @param {number} time_spent The time spent on the evaluation, in milliseconds.
 * @param {number} pv_idx The index of the pv that was updated.
 * @param {Object} current The move of which the info was updated.
 */
Engine.onInfoUpdate = (evaluation, time_spent, pv_idx, current) => {
	const is_for_current = current === current_variation[current_history_idx];
	if (current.eval === undefined) {
		current.eval = {depth: 0, nodes: 0, nps: 0, multipv: []};
	}
	if (is_for_current) {
		printLine(evaluation.multipv[pv_idx], pv_idx);
	}
	if (current === current_variation[current_history_idx]) {
		drawBestmoves(evaluation.multipv);
	}
	// It would be nice if JS had goto…
	if (current.eval.nodes <= evaluation.nodes) {
		// Only works because `engine.js` creates a new `pv` array for each command.
		current.eval.multipv[pv_idx] = Object.assign({}, evaluation.multipv[pv_idx]);
		current.eval_time = time_spent;
		if (pv_idx !== 0) {
			return;
		}
		current.eval.depth = evaluation.depth;
		current.eval.nodes = evaluation.nodes;
		current.eval.nps = evaluation.nps;
	} else if (pv_idx !== 0 || !is_for_current) {
		return;
	}
	printEval(evaluation);
};
/**
 * @param {number} time_spent The time spent on the evaluation.
 * @param {Object} current The move of which the search concluded.
 */
Engine.onEvalFinished = (time_spent, current) => {
	current.eval_time = time_spent;
	eval_speed_element.innerHTML = 'Finished';
};
clearLines();
if (engine_enabled) {
	await prodEngine();
};
engine_loaded = true;

//#endregion
