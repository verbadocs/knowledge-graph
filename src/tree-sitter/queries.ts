export const javascriptQuery = `
  (function_declaration) @block
  (method_definition) @block
  (class_declaration) @block
  (lexical_declaration
    (variable_declarator
      name: (identifier)
      value: (arrow_function))) @block
`;

export const typescriptQuery = `
  (function_declaration) @block
  (method_signature) @block
  (method_definition) @block
  (class_declaration) @block
`;

export const tsxQuery = typescriptQuery;

export const pythonQuery = `
  (function_definition) @block
  (class_definition) @block
`;
