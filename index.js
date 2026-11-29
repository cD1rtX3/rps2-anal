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

// 97 is 'a', and 49 is '1'.
const getSquareName = (x, y) => String.fromCharCode(97 + x, 49 + y);
const getNamedSquare = (name) => ({
	x: name.charCodeAt(0) - 97,
	y: name.charCodeAt(1) - 49,
});

const getStartpos = () => new Int8Array(JSON.parse('[\
	0,0,0,0,0,0,0,0,0,\
	0,0,0,1,2,0,0,0,0,\
	0,0,1,2,3,0,0,0,0,\
	0,1,2,3,0,0,0,0,0,\
	0,2,3,0,0,0,7,6,0,\
	0,0,0,0,0,7,6,5,0,\
	0,0,0,0,7,6,5,0,0,\
	0,0,0,0,6,5,0,0,0,\
	0,0,0,0,0,0,0,0,0\
]'));
/** The current pieces on the board, by row (*y*), then by column (*x*). */
let board = getStartpos();
let red_to_move = false;
let current_fullmove = 1;
let rule50 = 0;
let adjudication;
const empty_move_tree = '{"0":[{"from_idx":0,"depth":0}]}';
/**
 * A map from numeric variation IDs to arrays of moves. The zeroth element of
 * each array is an object in the form `{depth, from, from_idx}`, where `depth`
 * is the node's depth, `from` is the ID of the parent (or `undefined` if there
 * is none), and `from_idx` is the ply number of the starting position if the
 * node is the root or the location in the parent this variation is mentioned if
 * it isn't.
 *
 * Each subsequent element of the arrays is an object in the form `{piece, px,
 * py, tx, ty, captured, rule50_before}`, where `piece` is a string identifying
 * the moved piece, `px` and `py` are the coörds of the start square, `tx` and
 * `ty` are the coörds of the target square, `captured` is the piece which was
 * captured or zero if no piece was captured, and `rule50_before` is the
 * 100-move rule value before this move.
 *
 * Each element of each move array past the first along with the zeroth element
 * of the root, may additionally have fields called `variations`, `eval_time`,
 * and/or `eval`. If present: `variations` is a list of pairs `[move, id]` of
 * variations which can be branched into instead of the next move, where `move`
 * is the numeric form of the played move, and `id` is the id of the variation
 * to branch into; `eval_time` is the time spent on the evaluation; and `eval`
 * is an object in the form `{depth, nodes, nps, multipv}`, where `depth` is the
 * depth of the evaluation, `nodes` is the node count of the evaluation, `nps`
 * is the speed of the evaluation in nodes per second, and `multipv` is an array
 * of lines where each element is in the form `{score, pv}`, where `score` is
 * the score in centipawns, and `pv` is an array of moves in numeric form.
 *
 * The last move in a variation may have a field called `adjudication`, which,
 * if present, is the adjudication of the game after that move, with 1 being a
 * blue win, 0 being a draw, and −1 being a red win.
 */
let move_history = JSON.parse(empty_move_tree);
/** The ID of the variation we are in. */
let current_variation_id = '0';
/** A reference to the variation we are in. */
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

const setSide = () => {
	if (adjudication !== undefined) {
		Array.prototype.forEach.call(document.getElementsByClassName('stick'), (el) => {
			el.style.cssText = 'display: none;';
		});
		Array.prototype.forEach.call(document.getElementsByClassName('piece'), (el) => {
			el.setAttribute('disabled', 'disabled');
		});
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
	Array.prototype.forEach.call(
		document.getElementsByClassName(to_move + 'piece'),
		(el) => el.removeAttribute('disabled')
	);
	Array.prototype.forEach.call(
		document.getElementsByClassName(opponent + 'piece'),
		(el) => el.setAttribute('disabled', 'disabled')
	);
}
const board_element = document.getElementById('board');
let active_piece = null;
let drag_origin_x = 0;
let drag_origin_y = 0;
let active_square = {element: null};

const dragStart = (e) => {
	if (e.button !== 0) {
		return;
	}
	const parent = e.currentTarget.parentElement;
	const {x, y} = getNamedSquare(parent.id);
	if (!(board[9 * y + x] & 4) === red_to_move) {
		return;
	}
	if (active_square.element !== parent) {
		clearActiveSquare();
		active_square.x = x;
		active_square.y = y;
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
			const cell_name = getSquareName(x, y);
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
							? '<svg class="row coord" viewBox="0 0 1 1">'
								+ `<text x="1" y="0">${cell_name[1]}</text>`
							+ '</svg>'
							: ''
					) + (
						y === 0
							? '<svg class="column coord" viewBox="0 0 1 1">'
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
	Array.prototype.forEach.call(document.getElementsByClassName('cell'), (el) => {
		el.addEventListener('click', (e) => {
			if (e.button !== 0 || active_piece || !active_square.clicked) {
				return;
			}
			const {x: tx, y: ty} = getNamedSquare(el.id);
			if (tx < 0 || tx > 8 || ty < 0 || ty > 8) {
				return;
			}
			const {x: px, y: py} = active_square;
			if (px === tx && py === ty) {
				return;
			}
			clearActiveSquare();
			movePiece(px, py, tx, ty, false);
		})
	});
	Array.prototype.forEach.call(document.getElementsByClassName('piece'), (el) => {
		el.addEventListener('mousedown', dragStart);
	});
	setSide();
};
setUpBoard();
setSide();

//#endregion
//#region Context menu

const cursor_anchor = document.getElementById('cursor-anchor');
const updateCursorAnchor = (e) => {
	cursor_anchor.style.cssText
		= `left: ${e.clientX - 1}px; top: ${e.clientY - 1}px;`;
};

const sel_move = {};

let current_ctxmenu = null;
const clearCurrentCtxmenu = () => {
	sel_move.variation = undefined;
	sel_move.variation_id = undefined;
	sel_move.idx = undefined;
	if (!current_ctxmenu) {
		return;
	}
	current_ctxmenu.removeAttribute('style');
	current_ctxmenu = null;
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

const menuCallback = (menu) => (e) => {
	e.currentTarget.blur();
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
	updateCursorAnchor(e);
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
	menu.style.cssText = 'display: block;';
};
const stopPropagation = (e) => e.stopPropagation();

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
m_del.addEventListener('mouseup', deleteFromHere);
vm_del.addEventListener('mouseup', deleteFromHere);

moves_ctxmenu.addEventListener('contextmenu', preventDefault);
moves_ctxmenu.addEventListener('mousedown', stopPropagation);
m_force_var.addEventListener('mouseup', (e) => {
	if (e.button !== 0 && e.button !== 2) {
		return;
	}
	const id = getNextID();
	const prev = sel_move.variation[sel_move.idx - 1];
	if (prev.variations === undefined) {
		prev.variations = [];
	}
	prev.variations.push([getMoveNumeric(sel_move.variation[sel_move.idx]), id]);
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
});

vmoves_ctxmenu.addEventListener('contextmenu', preventDefault);
vmoves_ctxmenu.addEventListener('mousedown', stopPropagation);
const promoteVariation = () => {
	const header = sel_move.variation[0];
	const from = header.from;
	const parent = move_history[from];
	const from_idx = header.from_idx;
	const our_moves = sel_move.variation.splice(1);
	our_moves.forEach((v) => v.variations?.forEach((w) => {
		const w_header = move_history[w[1]][0];
		w_header.from = from;
		w_header.from_idx += from_idx;
	}));
	if (parent.length > from_idx + 1) {
		const parent_moves = parent.splice(from_idx + 1);
		parent_moves.forEach((v) => v.variations?.forEach((w) => {
			const w_header = move_history[w[1]][0];
			w_header.from = sel_move.variation_id;
			w_header.from_idx -= from_idx;
		}));
		parent[from_idx].variations.find((v) => v[1] === sel_move.variation_id)[0]
			= getMoveNumeric(parent_moves[0]);
		sel_move.variation.push(...parent_moves);
	} else {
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
vm_promote.addEventListener('mouseup', (e) => {
	if (e.button !== 0 && e.button !== 2) {
		return;
	}
	promoteVariation();
	clearCurrentCtxmenu();
});
vm_to_main.addEventListener('mouseup', (e) => {
	if (e.button !== 0 && e.button !== 2) {
		return;
	}
	while (sel_move.variation_id !== 0) {
		promoteVariation();
	}
	clearCurrentCtxmenu();
});
const moveVariation = (e) => {
	if (e.button !== 0 && e.button !== 2) {
		return;
	}
	const header = sel_move.variation[0];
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
vm_top.addEventListener('mouseup', moveVariation);
vm_up.addEventListener('mouseup', moveVariation);
vm_down.addEventListener('mouseup', moveVariation);
vm_bottom.addEventListener('mouseup', moveVariation);

//#endregion
//#region Move history

const getNotation = (move) => move.piece
		+ (move.captured ? 'x' : '')
		+ getSquareName(move.tx, move.ty);
const getMoveNumeric
	= (move) => move.px | (move.py << 4) | (move.tx << 8) | (move.ty << 12);

/**
 * Gets the board at a certain move in the move tree.
 *
 * @param variation_id The ID of the variation.
 * @param idx The index into the variation.
 * @param apply_to_real_board Whether we should apply the moves to the actual
 *     board.
 *
 * @return If `apply_to_real_board` is false, the board at that move. If
 *     `apply_to_real_board` is instead true, an array of where the existing
 *     pieces went after the operation, or −1 if the piece didn't exist before.
 */
const getBoardAtMove = (variation_id, idx, apply_to_real_board) => {
	const board_before = apply_to_real_board ? board : new Int8Array(board);
	let variation_id_before, variation_before, history_idx_before,
		rule50_before, fullmove_before, red_to_move_before;
	if (!apply_to_real_board) {
		variation_id_before = current_variation_id;
		variation_before = current_variation;
		history_idx_before = current_history_idx;
		rule50_before = rule50;
		fullmove_before = current_fullmove;
		red_to_move_before = red_to_move;
	}

	if (variation_id !== '0' && idx === 0) {
		const header = move_history[variation_id][0];
		variation_id = header.from;
		idx = header.from_idx;
	}
	let common_ancestor_id = current_variation_id;
	let variation_common_idx = idx;
	let variation_idx_hist;
	let variation_id_hist;
	if (variation_id === '0') {
		common_ancestor_id = '0';
	} else if (current_variation_id !== variation_id) {
		variation_idx_hist = [];
		variation_id_hist = [];
		let variation_ancestor_id = variation_id;
		let c0 = move_history[common_ancestor_id][0];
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

	// In order to animate, we need to know where the pieces came from.
	let old_from_new;
	if (apply_to_real_board) {
		old_from_new = new Int8Array(81).map((_, i) => board[i] ? i : -1);
	}

	const stepForward = () => {
		const item = current_variation[++current_history_idx];
		if (typeof(item) !== 'object') {
			return;
		}
		if (apply_to_real_board) {
			const old = 9 * item.py + item.px;
			old_from_new[9 * item.ty + item.tx] = old_from_new[old];
			old_from_new[old] = -1;
		}
		rule50 = board[9 * item.ty + item.tx] ? 0 : rule50 + 1;
		board[9 * item.ty + item.tx] = board[9 * item.py + item.px];
		board[9 * item.py + item.px] = 0;
		if (red_to_move) {
			current_fullmove++;
		}
		red_to_move = !red_to_move;
	};
	const stepBackward = () => {
		const item = current_variation[current_history_idx--];
		if (typeof(item) !== 'object') {
			return;
		}
		if (apply_to_real_board) {
			const old = 9 * item.ty + item.tx;
			old_from_new[9 * item.py + item.px] = old_from_new[old];
			old_from_new[old] = -1;
		}
		board[9 * item.py + item.px] = board[9 * item.ty + item.tx];
		board[9 * item.ty + item.tx] = item.captured;
		rule50 = item.rule50_before;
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
	if (apply_to_real_board) {
		adjudication = current_variation[current_history_idx].adjudication;
		return old_from_new;
	}
	current_variation_id = variation_id_before;
	current_variation = variation_before;
	current_history_idx = history_idx_before;
	rule50 = rule50_before;
	current_fullmove = fullmove_before;
	red_to_move = red_to_move_before;
	const board_after = board;
	board = board_before;
	return board_after;
};

const navigateToMove = (variation_id, idx, don_t_animate) => {
	document.getElementById(`${current_variation_id}:${current_history_idx}`)
		?.removeAttribute('active');

	const should_animate = !don_t_animate && !matchMedia('(prefers-reduced-motion)').matches;
	const old_from_new = getBoardAtMove(variation_id, idx, true);

	[...document.getElementsByClassName('crown')].forEach((el) => el.remove());
	setUpBoard();
	if (should_animate) {
		const cell_size
			= document.getElementsByClassName('cell').item(0).getBoundingClientRect().width;
		Array.prototype.forEach.call(document.getElementsByClassName('piece'), (el) => {
			const {x, y} = getNamedSquare(el.parentElement.id);
			const new_pos = 9 * y + x;
			const old_pos = old_from_new[new_pos];
			if (old_pos !== -1) {
				if (old_pos === new_pos) {
					return;
				}
				const off_x = cell_size * (old_pos % 9 - x);
				const off_y = cell_size * (y - Math.floor(old_pos / 9));
				el.style.cssText
					= `transition: none; transform: translateX(${off_x}px) translateY(${off_y}px);`;
			} else {
				el.style.cssText = `transition: none; opacity: 0;`;
			}
			setTimeout(() => el.removeAttribute('style'));
		});
	}

	if (idx > 0) {
		document.getElementById(`${variation_id}:${idx}`).setAttribute('active', 'active');
		const last_move = current_variation[current_history_idx];
		document.getElementById(getSquareName(last_move.px, last_move.py)).className
			= 'previous cell';
		document.getElementById(getSquareName(last_move.tx, last_move.ty)).className
			= 'previous cell';
	}

	updateEvaluation();
}

const moveCallback = (e) => {
	e.currentTarget.blur();
	if (e.currentTarget.getAttribute('active')) {
		return;
	}
	const move = e.currentTarget.id.split(':');
	move[1] = Number(move[1]);
	navigateToMove(...move, false);
};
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
	const variation = move_history[id];
	const on_this = current_variation_id === id;
	let previous, current;
	for (let i = 1; i < variation.length; i++, ply++) {
		previous = current;
		current = variation[i];
		moves_html
			+= '<button'
				+ ` class="variation-move" id="${id}:${i}"`
				+ (on_this && i === current_history_idx ? 'active="active"' : '')
			+ '>'
				+ `${(ply >> 1) + 1}${ply & 1 ? '&hellip;' : '.'}&nbsp;`
				+ getNotation(current)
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
	const root_variation = move_history['0'];
	let moves_html = '';
	let current = root_variation[0];
	let ply = current.from_idx;
	let have_fullmove_label = false;
	const on_this = current_variation_id === '0';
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
	const addCallback = (menu) => (el) => {
		if (el.className.includes('gap')) {
			return;
		}
		el.addEventListener('click', moveCallback);
		el.addEventListener('contextmenu', menuCallback(menu));
	}
	Array.prototype.forEach.call(
		document.getElementsByClassName('move'),
		addCallback(moves_ctxmenu)
	);
	Array.prototype.forEach.call(
		document.getElementsByClassName('variation-move'),
		addCallback(vmoves_ctxmenu)
	);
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
		default:
	}
});

//#endregion
//#region Piece movement

const couldTake = (piece, target_piece) => {
	// The piece has to be ours.
	if (!(piece & 3) || !!(piece & 4) !== red_to_move) {
		return false;
	}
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
			const square_element = document.getElementById(getSquareName(x, y));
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
 * @param {number[][]} board The board before the move was played.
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
			if (board[qy][qx] === piece) {
				disambig = true;
				break;
			}
		}
	}
	const same_in_same_row
		= tx - 1 >= 0 && px !== tx - 1 && board[py][tx - 1] === piece
			|| px !== tx && board[py][tx] === piece
			|| tx + 1 <= 8 && px !== tx + 1 && board[py][tx + 1] === piece;
	const same_in_same_col
		= ty - 1 >= 0 && py !== ty - 1 && board[ty - 1][px] === piece
			|| py !== ty && board[ty]?.[px] === piece
			|| ty + 1 <= 8 && py !== ty + 1 && board[ty + 1][px] === piece;
	return piece_letters[piece & 3] + (
		same_in_same_row
			? same_in_same_col ? getSquareName(px, py) : String.fromCharCode(97 + px)
			: same_in_same_col
				? String.fromCharCode(49 + py)
				: disambig ? String.fromCharCode(97 + px) : ''
	);
};

/**
 * Fills in a move and puts it on the history tree.
 *
 * @param {number} px The origin x-coördinate.
 * @param {number} py The origin y-coördinate.
 * @param {number} tx The target x-coördinate.
 * @param {number} ty The target y-coördinate.
 * @param {{piece: string, captured: number, rule50_before: number}} move The
 *     move to fill and put.
 */
const fillAndPutMove = (px, py, tx, ty, move) => {
	move.px = px;
	move.py = py;
	move.tx = tx;
	move.ty = ty;
	if ((board[80] ^ 4) > 4) {
		adjudication = 1;
	} else if (board[0] > 4) {
		adjudication = -1;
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
		// Stalemate.
		adjudication = 2 * Number(red_to_move) - 1;
	} else if (rule50 === 200) {
		adjudication = 0;
	}
	move.adjudication = adjudication;
	const next = current_variation[current_history_idx + 1];
	if (next !== undefined
			&& next.px === px && next.py === py
			&& next.tx === tx && next.ty === ty) {
		current_history_idx++;
		return;
	}
	const curr = current_variation[current_history_idx];
	const move_numeric = getMoveNumeric(move);
	let curr_variations;
	if (curr.variations !== undefined) {
		curr_variations = curr.variations;
		for (let i = 0; i < curr_variations.length; i++) {
			if (curr_variations[i][0] !== move_numeric) {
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
	curr.variations.push([move_numeric, id]);
	current_variation = move_history[id];
	current_variation_id = id;
	current_history_idx = 1;
};
const movePiece = (px, py, tx, ty, from_drag) => {
	if (adjudication !== undefined) {
		return;
	}
	// Pieces move like kings.
	if (px == tx && py == ty || Math.abs(tx - px) > 1 || Math.abs(ty - py) > 1) {
		return;
	}
	const piece = board[9 * py + px];
	const target_piece = board[9 * ty + tx];
	if (!couldTake(piece, target_piece)) {
		return;
	}
	const name = getAlgPieceName(px, py, tx, ty, board, piece);
	board[9 * py + px] = 0;
	board[9 * ty + tx] = piece;
	red_to_move = !red_to_move;
	current_fullmove += 1 - Number(red_to_move);
	fillAndPutMove(px, py, tx, ty, {
		piece: name,
		captured: target_piece,
		rule50_before: rule50,
	});
	rule50 = target_piece ? 0 : rule50 + 1;
	// TODO: immediate mode garbage
	printMoves();

	const piece_element = document.getElementById(getSquareName(px, py))
			.getElementsByClassName('piece')
			.item(0);
	if (!piece_element) {
		throw Error('Tried to move logical piece which doesn\'t exist in the DOM.');
	}
	piece_element.remove();
	const target_square = document.getElementById(getSquareName(tx, ty));
	target_square.getElementsByClassName('piece').item(0)?.remove();
	target_square.appendChild(piece_element);
	// We need to clone the collection since we're messing with it while iterating.
	[...document.getElementsByClassName('previous cell')]
		.forEach((el) => el.className = 'cell');
	document.getElementById(getSquareName(px, py)).className = 'previous cell';
	document.getElementById(getSquareName(tx, ty)).className = 'previous cell';
	setSide();
	// stupid browser bug
	Array.prototype.forEach.call(document.getElementsByClassName('piece'), (el) => {
		el.addEventListener('mousedown', dragStart);
	});
	if (!from_drag && !matchMedia?.('(prefers-reduced-motion)')?.matches) {
		const rect = board_element.getBoundingClientRect();
		// The board should be square.
		const size = (rect.width - 2) / 9;
		piece_element.style.cssText = 'transition: none; '
				// The y-axis is inverted.
				+ `transform: translate(${(px - tx) * size}px, ${(ty - py) * size}px);`;
		setTimeout(() => piece_element.removeAttribute('style'));
	}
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
		active_square.element = null;
	}
	active_square.clicked = false;
};
const dragRelease = (e) => {
	if (!active_piece) {
		return;
	}
	const piece = active_piece;
	active_piece = null;
	const {x: tx, y: ty} = getMousedCell(e);
	if (0 <= tx && tx <= 8 && 0 <= ty && ty <= 8) {
		const parent = piece.parentElement;
		const {x: px, y: py} = getNamedSquare(parent.id);
		if (px === tx && py === ty && !active_square.clicked) {
			active_square.clicked = true;
		} else {
			clearActiveSquare();
			movePiece(px, py, tx, ty, true);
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
document.addEventListener('mouseup', dragRelease);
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
document.addEventListener('mousemove', dragPiece);

//#endregion
//#region Arrows

const arrowCircle = (x, y, color, is_ghost) => (
	'<circle'
		+ ` id="${is_ghost ? 'ghost' : `arr${x}${y}${x}${y}`}"`
		+ (is_ghost ? 'opacity="0.707"' : '')
		+ ` cx="${x}" cy="${y}"`
		+ ' r="0.46875"'
		+ ' fill="none"'
		+ ` stroke="var(--color-${color})"`
		+ ' stroke-width="0.0625" />'
);
const arrowPoint = (px, py, tx, ty, color, is_ghost, width, anon) => {
	width *= 0.15625;
	// We have to manually subtract the stroke width from the length.
	const w = tx - px, h = ty - py;
	const norm = width / Math.hypot(w, h);
	return '<line'
		+ (anon ? '' : ` id="${is_ghost ? 'ghost' : `arr${px}${py}${tx}${ty}`}"`)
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

const arrow_element = document.getElementById('arrows-inner');
const drawn_arrows = new Map();
const drawArrow = (px, py, tx, ty, color) => {
	if (tx < 0 || tx > 8 || ty < 0 || ty > 8) {
		return;
	}
	const arrow_id = `arr${px}${py}${tx}${ty}`;
	const entry = drawn_arrows.get(arrow_id);
	if (entry !== undefined) {
		document.getElementById(arrow_id).remove();
		if (entry === color) {
			drawn_arrows.delete(arrow_id);
			return;
		}
	}
	drawn_arrows.set(arrow_id, color);
	arrow_element.innerHTML += px === tx && py === ty
			? arrowCircle(px, py, color, false)
			: arrowPoint(px, py, tx, ty, color, false, 1, false);
};

let ghost = {present: false};
const drawGhost = () => {
	const arrow_id = `arr${ghost.px}${ghost.py}${ghost.tx}${ghost.ty}`;
	const entry = drawn_arrows.get(arrow_id);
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
	const arrow_id = `arr${ghost.px}${ghost.py}${ghost.tx}${ghost.ty}`;
	const entry = drawn_arrows.get(arrow_id);
	if (entry !== undefined) {
		document.getElementById(arrow_id).removeAttribute('opacity');
		if (entry === ghost.color) {
			return;
		}
	}
	document.getElementById('ghost').remove();
};
board_element.addEventListener('mousedown', (e) => {
	if (e.button !== 2) {
		drawn_arrows.clear();
		arrow_element.innerHTML = '';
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
document.addEventListener('mousemove', (e) => {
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
document.addEventListener('mouseup', (e) => {
	if (e.button !== 2 || !ghost.present) {
		return;
	}
	eraseGhost();
	ghost.present = false;
	drawArrow(ghost.px, ghost.py, ghost.tx, ghost.ty, ghost.color);
});

//#endregion
//#region Sidebar

let active_icon;
let sidebar_content;

const clearActiveIcon = () => {
	if (!active_icon) {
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
	e.currentTarget.blur();
	// jank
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
	sidebar_content.style.cssText = 'display: block;';
}

Array.prototype.forEach.call(
	document.getElementsByClassName('bar-item'),
	(el) => {
		el.addEventListener('click', setActiveIcon);
		el.addEventListener('mousedown', stopPropagation);
	}
);
Array.prototype.forEach.call(
	document.getElementsByClassName('sidebar-content'),
	(el) => el.addEventListener('mousedown', stopPropagation)
);

document.getElementById('theme').addEventListener('change', (e) => {
	const theme = e.currentTarget.value;
	if (!theme) {
		setOption('theme', undefined);
		document.documentElement.setAttribute('theme', getSystemTheme());
		return;
	}
	setOption('theme', theme);
	document.documentElement.setAttribute('theme', theme);
});

document.addEventListener('mousedown', (e) => {
	if (e.button !== 0) {
		return;
	}
	clearCurrentCtxmenu();
	clearActiveIcon();
});

//#endregion
//#region Saving/Loading

const re_int = /^[+-]?[0-9]+$/;
window.loadFen = (fen) => {
	const tokens = fen.split(' ');
	if (tokens.length < 2 || tokens.length > 4 || tokens[1].length !== 1) {
		return;
	}
	const fen_rows = tokens[0].split('/');
	if (fen_rows.length !== 9) {
		return false;
	}
	const parsed_board = [];
	for (const fen_row of fen_rows) {
		const N = fen_row.length;
		if (N > 9) {
			return false;
		}
		const row = [];
		let was_gap = false;
		for (let i = 0; i < N; i++) {
			const c = fen_row.charCodeAt(i);
			if (49 <= c && c <= 57) {
				if (was_gap) {
					return false;
				}
				was_gap = true;
				row.push(...[...Array(c - 48)].map(() => 0));
				continue;
			}
			was_gap = false;
			switch (c) {
				default:
					return false;
				case 82:
					row.push(BLUE|ROCK);
					break;
				case 80:
					row.push(BLUE|PAPER);
					break;
				case 83:
					row.push(BLUE|SCISSORS);
					break;
				case 114:
					row.push(RED|ROCK);
					break;
				case 112:
					row.push(RED|PAPER);
					break;
				case 115:
					row.push(RED|SCISSORS);
			}
		}
		if (row.length !== 9) {
			return false;
		}
		parsed_board.push(row);
	}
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
	let parsed_fullmove = 1;
	if (tokens.length >= 3 && tokens[2].match(re_int)) {
		const value = parseInt(tokens[2]);
		if (0 <= value && value <= 200) {
			parsed_rule50 = value;
		}
	}
	if (tokens.length >= 4 && tokens[3].match(re_int)) {
		const value = parseInt(tokens[3]);
		if (0 <= value && value <= 1901) {
			parsed_fullmove = value || 1;
		}
	}
	move_history = JSON.parse(empty_move_tree);
	current_variation_id = '0';
	current_variation = move_history[current_variation_id];
	current_history_idx = 0;
	board = parsed_board;
	red_to_move = parsed_red_to_move;
	rule50 = parsed_rule50;
	current_fullmove = parsed_fullmove;
	move_history['0'][0].from_idx = 2 * (current_fullmove - 1) + Number(red_to_move);
	printMoves();
	navigateToMove('0', 0, true);
	return true;
};

//#endregion
//#region Importing

// TODO: https://meaf.us/rps/api/past_games

/** @param {string} game_id */
const loadMeafGame = (game_id) => {
	// https://meaf.us/rps2/api/game_history
};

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
let eval_depth_element = null;
let eval_speed_element = null;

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
const lineMoveMouseOver = (e) => {
	const {[0]: line_no, [1]: idx}
		= e.currentTarget.id.split(':').splice(1).map(Number);
	const pv = current_variation[current_history_idx].eval.multipv[line_no].pv;
	let arrows = '';
	for (let i = 0; i <= idx; i++) {
		const numeric = pv[i];
		arrows += arrowPoint(
			(numeric & 15),
			8 - ((numeric >> 4) & 15),
			((numeric >> 8) & 15),
			8 - (numeric >> 12),
			8, false, 1, true
		);
	}
	bestmove_element.style.cssText = 'display: none;';
	engine_preview_element.innerHTML = arrows;
};
const lineMoveFocus = (e) => {
	if (was_click) {
		return;
	}
	document.getElementById('line-' + String(e.currentTarget.id.split(':')[1]))
		.setAttribute('focus', 'focus');
};
const lineMoveBlur = (e) => {
	document.getElementById('line-' + String(e.currentTarget.id.split(':')[1]))
		.removeAttribute('focus');
};
const lineMoveMouseUp = (e) => {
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
		const px = numeric & 15;
		const py = (numeric >> 4) & 15;
		const tx = (numeric >> 8) & 15;
		const ty = numeric >> 12;
		const piece = board_clone[9 * py + px];
		const target_piece = board_clone[9 * ty + tx];
		const name = getAlgPieceName(px, py, tx, ty, board_clone, piece);
		board_clone[9 * ty + tx] = piece;
		board_clone[9 * py + px] = 0;
		red_to_move = !red_to_move;
		current_fullmove += 1 - Number(red_to_move);
		fillAndPutMove(px, py, tx, ty, {
			piece: name,
			captured: target_piece,
			rule50_before: rule50,
		});
		rule50 = target_piece ? 0 : rule50 + 1;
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
const printLine = (line, line_no) => {
	if (!line || !line.pv || !line.pv.length) {
		return;
	}
	const line_element = document.getElementById('line-' + String(line_no));
	if (!line_element) {
		return;
	}
	let line_html = '<svg viewbox="0 0 6 8" aria-hidden="true">'
				+ '<path d="M 1 3 l 2 2 l 2 -2" />'
			+ '</svg>'
			+ `<h2>${getEvalString(line.score)}</h2>`;
	const board_clone = new Int8Array(board);
	const pv = line.pv;
	let i = 0;
	let fullmove_clone = current_fullmove;
	let red_to_move_clone = red_to_move;
	// messed up and evil `for` loop
	while (true) {
		const numeric = pv[i];
		const px = numeric & 15;
		const py = (numeric >> 4) & 15;
		const tx = (numeric >> 8) & 15;
		const ty = numeric >> 12;
		const piece = board_clone[9 * py + px];
		line_html += `<button id="lmove:${line_no}:${i}" class="line-move">`
				+ (
					i !== 0 && !red_to_move_clone
						? `${fullmove_clone}.&nbsp;`
						: ''
				)
				+ getAlgPieceName(px, py, tx, ty, board_clone, piece)
				+ (board_clone[9 * ty + tx] ? 'x' : '')
				+ getSquareName(tx, ty)
			+ '</button>';
		fullmove_clone += Number(red_to_move_clone);
		red_to_move_clone = !red_to_move_clone;
		i++;
		if (i >= pv.length) {
			break;
		}
		board_clone[9 * py + px] = 0;
		board_clone[9 * ty + tx] = piece;
	}
	clearEnginePreview();
	line_element.innerHTML = line_html;
	Array.prototype.forEach.call(
		line_element.getElementsByClassName('line-move'),
		(el) => {
			el.addEventListener('mousedown', stopPropagation)
			el.addEventListener('mouseup', lineMoveMouseUp, {once: true});
			el.addEventListener('mouseover', lineMoveMouseOver);
			el.addEventListener('mouseout', clearEnginePreview);
			el.addEventListener('focus', lineMoveFocus);
			el.addEventListener('blur', lineMoveBlur);
		}
	);
};

let opened_line = -1;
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
	Array.prototype.forEach.call(
		document.getElementsByClassName('eval-line'),
		(el) => {el.addEventListener('mousedown', lineMouseDown);}
	);
};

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
			(numeric & 15),
			8 - ((numeric >> 4) & 15),
			((numeric >> 8) & 15),
			8 - (numeric >> 12),
			8, false,
			i === 0 ? 1 : Math.SQRT1_2 * accuracy * accuracy,
			true
		);
	}).join('');
};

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
const ariaFormatOption = (name, value) => {
	switch (name) {
		case 'think-time':
			if (value === Infinity) {
				return 'Infinite';
			}
			return String(0.1 * Math.round(0.01 * value))
				+ ' second'
				+ (value === 1000 ? '' : 's');
		case 'tt-size':
			return String(value) + ' megabyte' + (value === 1 ? '' : 's');
		default:
	}
	throw Error('Tried to aria format non-aria option.');
};

const updateEvaluation = async () => {
	if (!engine_loaded) {
		return;
	}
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
};

//#endregion
//#region Engine Options

const inPiecesFrom = (option_value) => option_value === 'pieces';
let eval_in_pieces = inPiecesFrom(getOption('units'));
document.getElementById('units').addEventListener('change', (e) => {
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
			Engine.setOption('MultiPV', engine_lines);
			clearLines();
			Engine.resumeThinking();
		} catch (_) {}
	})();
};
const linesListener = () => {
	updateLines(Number(lines_element.value), false);
};
lines_element.addEventListener('change', () => {
	updateLines(Number(lines_element.value), true);
});
const removeLinesListener = () => {
	document.removeEventListener('mousemove', linesListener);
	document.removeEventListener('mouseup', removeLinesListener);
};
lines_element.addEventListener('mousedown', () => {
	document.addEventListener('mousemove', linesListener);
	document.addEventListener('mouseup', removeLinesListener);
	setTimeout(linesListener);
});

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
	document.removeEventListener('mousemove', thinkTimeListener);
	document.removeEventListener('mouseup', removeThinkTimeListener);
};
think_time_element.addEventListener('mousedown', () => {
	document.addEventListener('mousemove', thinkTimeListener);
	document.addEventListener('mouseup', removeThinkTimeListener);
	setTimeout(thinkTimeListener);
});

let engine_tt_size = Number(getOption('tt-size'));
const tt_size_element = document.getElementById('tt-size');
document.getElementById('tt-size-value').innerHTML
	= formatOption('tt-size', engine_tt_size);
tt_size_element.ariaValueText = ariaFormatOption('tt-size', engine_tt_size);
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
	document.removeEventListener('mousemove', TTSizeListener);
	document.removeEventListener('mouseup', removeTTSizeListener);
};
tt_size_element.addEventListener('mousedown', () => {
	document.addEventListener('mousemove', TTSizeListener);
	document.addEventListener('mouseup', removeTTSizeListener);
	setTimeout(TTSizeListener);
});

let engine_threads = Number(getOption('threads'));
const threads_element = document.getElementById('threads');
document.getElementById('threads-value').innerHTML
	= formatOption('threads', engine_threads);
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
				} catch (_) {}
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
	document.removeEventListener('mousemove', threadsListener);
	document.removeEventListener('mouseup', removeThreadsListener);
};
threads_element.addEventListener('mousedown', () => {
	document.addEventListener('mousemove', threadsListener);
	document.addEventListener('mouseup', removeThreadsListener);
	setTimeout(threadsListener);
});

//#endregion
// Engine loading must be done last.
//#region Engine Loading

let engine_has_fataled = false;
const engineFatal = (message) => {
	engine_has_fataled = true;
	document.getElementById('eval-box').innerHTML = '<h1 class="eval-error">'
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
	});
} catch (e) {
	throw engineFatal(e);
}
engine_name_element.innerHTML = 'Hushhush 1.6 '
		+ (Engine.getOptionValue('Use NNUE') === 'true' ? '640&nbsp;KB' : 'HCE');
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
		tt_size_element.ariaValueMax
			= String(max) + ' megabyte' + (max === 1 ? '' : 's');
		if (Number(tt_size_element.value) > max) {
			tt_size_element.value = String(max);
			tt_size_element.ariaValueText = tt_size_element.ariaValueMax;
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
	engine_lines = Engine.setOption('MultiPV', engine_lines);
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
Engine.onInfoUpdate = (evaluation, time_spent, pv_idx, current) => {
	if (current.eval === undefined) {
		current.eval = {depth: 0, nodes: 0, nps: 0, multipv: []};
	}
	printLine(evaluation.multipv[pv_idx], pv_idx);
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
	} else if (pv_idx !== 0) {
		return;
	}
	printEval(evaluation);
};
Engine.onEvalFinished = (depth) => {
	eval_speed_element.innerHTML = 'Finished';
};
clearLines();
await Engine.sendPosition(getFen(), current_variation[current_history_idx]);
engine_loaded = true;

//#endregion
