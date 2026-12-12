const words =
  "lorem ipsum dolor sit amet consectetur adipiscing elit sed do eiusmod tempor incididunt ut labore et dolore magna aliqua enim ad minim veniam quis nostrud exercitation ullamco laboris nisi aliquip ex ea commodo consequat".split(
    " ",
  );

export const reply = () => ({
  text: Array.from(
    { length: 10 + Math.floor(Math.random() * 40) },
    () => words[Math.floor(Math.random() * words.length)],
  ).join(" "),
});
