export class Greeter {
  constructor(private name: string) {}
  greet() {
    return `Hello, ${this.name}`;
  }
  big() {
    return Array.from({ length: 400 }, (_, i) => i).join(",");
  }
}
export function add(a: number, b: number) {
  return a + b;
}
export const mul = (a: number, b: number) => a * b;
