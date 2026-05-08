use wasm_bindgen::prelude::*;

const ROWS: usize = 8;
const COLS: usize = 8;

#[wasm_bindgen]
pub struct Game {
    board: Vec<Vec<u32>>,
    score: u32,
}

#[wasm_bindgen]
impl Game {
    #[wasm_bindgen(constructor)]
    pub fn new() -> Game {
        let mut game = Game {
            board: vec![vec![0; COLS]; ROWS],
            score: 0,
        };
        game.init_board();
        game
    }

    fn init_board(&mut self) {
        for r in 0..ROWS {
            for c in 0..COLS {
                self.board[r][c] = Game::random_candy();
            }
        }
        while self.has_matches() {
            for r in 0..ROWS {
                for c in 0..COLS {
                    if self.is_part_of_match(r, c) {
                        self.board[r][c] = Game::random_candy();
                    }
                }
            }
        }
    }

    fn random_candy() -> u32 {
        (js_sys::Math::random() * 6.0) as u32
    }

    pub fn get_cell(&self, row: usize, col: usize) -> u32 {
        self.board[row][col]
    }

    pub fn set_cell(&mut self, row: usize, col: usize, val: u32) {
        self.board[row][col] = val;
    }

    pub fn get_board(&self) -> Vec<u32> {
        let mut flat = Vec::with_capacity(ROWS * COLS);
        for r in 0..ROWS {
            for c in 0..COLS {
                flat.push(self.board[r][c]);
            }
        }
        flat
    }

    pub fn set_board(&mut self, flat: Vec<u32>) {
        for r in 0..ROWS {
            for c in 0..COLS {
                self.board[r][c] = flat[r * COLS + c];
            }
        }
    }

    pub fn get_score(&self) -> u32 {
        self.score
    }

    pub fn set_score(&mut self, s: u32) {
        self.score = s;
    }

    pub fn swap(&mut self, r1: usize, c1: usize, r2: usize, c2: usize) -> bool {
        let val1 = self.board[r1][c1];
        let val2 = self.board[r2][c2];
        self.board[r1][c1] = val2;
        self.board[r2][c2] = val1;
        let has = self.has_matches();
        if !has {
            self.board[r1][c1] = val1;
            self.board[r2][c2] = val2;
        }
        has
    }

    fn has_matches(&self) -> bool {
        for r in 0..ROWS {
            for c in 0..COLS {
                let v = self.board[r][c];
                if c + 2 < COLS && v == self.board[r][c+1] && v == self.board[r][c+2] {
                    return true;
                }
                if r + 2 < ROWS && v == self.board[r+1][c] && v == self.board[r+2][c] {
                    return true;
                }
            }
        }
        false
    }

    fn is_part_of_match(&self, r: usize, c: usize) -> bool {
        let v = self.board[r][c];
        if c + 2 < COLS && v == self.board[r][c+1] && v == self.board[r][c+2] { return true; }
        if c >= 1 && c + 1 < COLS && v == self.board[r][c-1] && v == self.board[r][c+1] { return true; }
        if c >= 2 && v == self.board[r][c-1] && v == self.board[r][c-2] { return true; }
        if r + 2 < ROWS && v == self.board[r+1][c] && v == self.board[r+2][c] { return true; }
        if r >= 1 && r + 1 < ROWS && v == self.board[r-1][c] && v == self.board[r+1][c] { return true; }
        if r >= 2 && v == self.board[r-1][c] && v == self.board[r-2][c] { return true; }
        false
    }

    pub fn process_matches(&mut self) -> bool {
        let mut matches = Vec::new();
        for r in 0..ROWS {
            for c in 0..COLS {
                if self.is_part_of_match(r, c) {
                    matches.push((r, c));
                }
            }
        }
        if matches.is_empty() {
            return false;
        }
        self.score += (matches.len() * 10) as u32;
        for (r, c) in &matches {
            self.board[*r][*c] = 99;
        }
        self.drop_candies();
        true
    }

    fn drop_candies(&mut self) {
        for c in 0..COLS {
            let mut write_row = ROWS - 1;
            for r in (0..ROWS).rev() {
                if self.board[r][c] != 99 {
                    self.board[write_row][c] = self.board[r][c];
                    if write_row != r {
                        self.board[r][c] = 99;
                    }
                    if write_row > 0 {
                        write_row -= 1;
                    }
                }
            }
            for r in (0..=write_row).rev() {
                self.board[r][c] = Game::random_candy();
            }
        }
    }
}
